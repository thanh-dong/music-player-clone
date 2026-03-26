/**
 * fMP4 (fragmented MP4 / ISO BMFF) box parser for streaming FFmpeg output.
 *
 * FFmpeg with `-f mp4 -movflags frag_keyframe+empty_moov+default_base_moof`
 * outputs a sequence of ISO BMFF boxes to stdout:
 *
 *   [ftyp][moov][moof][mdat][moof][mdat]...
 *
 * Each box has an 8-byte header:
 *   - bytes 0-3: big-endian uint32 total size (header + payload)
 *   - bytes 4-7: 4-byte ASCII type code
 *
 * This parser groups:
 *   - `ftyp` + `moov` (and any other pre-moof boxes) as the "init" segment
 *   - Each `moof` + `mdat` pair as a "media" segment
 */

const BOX_HEADER_SIZE = 8;
const MIN_BOX_SIZE = 8;

/** Segment types emitted by the parser. */
export type Fmp4SegmentType = "init" | "media";

/** Callback invoked when a complete segment is ready. */
export type Fmp4SegmentCallback = (type: Fmp4SegmentType, data: ArrayBuffer) => void;

/**
 * Read the 4-byte ASCII box type starting at `offset + 4`.
 */
function readBoxType(buf: Uint8Array, offset: number): string {
  return String.fromCharCode(buf[offset + 4], buf[offset + 5], buf[offset + 6], buf[offset + 7]);
}

/**
 * Read the 4-byte big-endian uint32 box size at `offset`.
 */
function readBoxSize(buf: Uint8Array, offset: number): number {
  return (
    ((buf[offset] << 24) | (buf[offset + 1] << 16) | (buf[offset + 2] << 8) | buf[offset + 3]) >>> 0
  );
}

/**
 * Concatenate two Uint8Arrays into a new one.
 */
function concatBuffers(a: Uint8Array, b: Uint8Array): Uint8Array {
  const result = new Uint8Array(a.length + b.length);
  result.set(a, 0);
  result.set(b, a.length);
  return result;
}

/**
 * Streaming fMP4 box parser.
 *
 * Feed raw bytes from FFmpeg stdout via `push()`. The parser accumulates data,
 * detects box boundaries, and emits complete init/media segments via `onSegment`.
 */
export class Fmp4Parser {
  /** Callback invoked when a complete segment is ready. */
  onSegment: Fmp4SegmentCallback = () => {};

  /** Internal buffer for incomplete data across push() calls. */
  private buffer: Uint8Array = new Uint8Array(0);

  /** Accumulated boxes for the init segment (pre-moof boxes). */
  private initBoxes: Uint8Array[] = [];

  /** Whether the init segment has already been emitted. */
  private initEmitted = false;

  /** Accumulated box for the current moof (first half of a media segment). */
  private pendingMoof: Uint8Array | null = null;

  /**
   * Feed a chunk of raw bytes from the FFmpeg stdout stream.
   */
  push(chunk: Uint8Array): void {
    this.buffer = this.buffer.length === 0 ? chunk : concatBuffers(this.buffer, chunk);

    this.drain();
  }

  /**
   * Reset all internal state, clearing buffers and pending segments.
   */
  reset(): void {
    this.buffer = new Uint8Array(0);
    this.initBoxes = [];
    this.initEmitted = false;
    this.pendingMoof = null;
  }

  /**
   * Try to consume complete boxes from the internal buffer.
   */
  private drain(): void {
    while (this.buffer.length >= BOX_HEADER_SIZE) {
      const boxSize = readBoxSize(this.buffer, 0);

      // Validate box size
      if (boxSize < MIN_BOX_SIZE) {
        console.error(
          `[fmp4-parser] Invalid box size ${boxSize} (must be >= ${MIN_BOX_SIZE}), resetting`,
        );
        this.reset();
        return;
      }

      // Not enough data for the full box yet — wait for more
      if (this.buffer.length < boxSize) {
        return;
      }

      // Extract the complete box
      const box = this.buffer.slice(0, boxSize);
      this.buffer = this.buffer.slice(boxSize);

      const type = readBoxType(box, 0);
      this.handleBox(type, box);
    }
  }

  /**
   * Process a single complete box.
   */
  private handleBox(type: string, box: Uint8Array): void {
    if (type === "moof") {
      // First moof encountered means init segment is complete
      if (!this.initEmitted && this.initBoxes.length > 0) {
        this.emitInit();
      }
      // Start a new media segment
      this.pendingMoof = box;
      return;
    }

    if (type === "mdat") {
      if (this.pendingMoof) {
        // Complete media segment: moof + mdat
        const segment = concatBuffers(this.pendingMoof, box);
        this.pendingMoof = null;
        this.onSegment("media", segment.buffer as ArrayBuffer);
      }
      // mdat without a preceding moof is ignored (shouldn't happen in valid fMP4)
      return;
    }

    // Any other box type (ftyp, moov, styp, etc.) before the first moof
    // is part of the init segment.
    if (!this.initEmitted) {
      this.initBoxes.push(box);
    }
  }

  /**
   * Concatenate all init boxes and emit the init segment.
   */
  private emitInit(): void {
    const totalSize = this.initBoxes.reduce((sum, b) => sum + b.length, 0);
    const init = new Uint8Array(totalSize);
    let offset = 0;
    for (const box of this.initBoxes) {
      init.set(box, offset);
      offset += box.length;
    }
    this.initEmitted = true;
    this.initBoxes = [];
    this.onSegment("init", init.buffer as ArrayBuffer);
  }
}
