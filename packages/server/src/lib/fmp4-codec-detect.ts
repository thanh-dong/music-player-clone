/**
 * Extract exact MSE codec strings from an fMP4 init segment (ftyp + moov).
 *
 * Parses ISO BMFF boxes to find the sample description (stsd) entries in each
 * track, then reads the codec configuration boxes (avcC, vpcC, etc.) to build
 * a precise codec string that matches the actual bitstream — preventing the
 * MSE "codec mismatch" error that occurs when profile/level don't match.
 */

interface Box {
  type: string;
  offset: number;
  size: number;
}

function readBoxes(data: Uint8Array, offset: number, end: number): Box[] {
  const boxes: Box[] = [];
  let pos = offset;
  while (pos + 8 <= end) {
    const view = new DataView(data.buffer, data.byteOffset + pos, 4);
    const size = view.getUint32(0);
    if (size < 8 || pos + size > end) break;
    const type = String.fromCharCode(data[pos + 4], data[pos + 5], data[pos + 6], data[pos + 7]);
    boxes.push({ type, offset: pos, size });
    pos += size;
  }
  return boxes;
}

function findBox(data: Uint8Array, offset: number, end: number, type: string): Box | null {
  const boxes = readBoxes(data, offset, end);
  return boxes.find((b) => b.type === type) ?? null;
}

function hex(n: number): string {
  return n.toString(16).toUpperCase().padStart(2, "0");
}

function pad2(n: number): string {
  return n.toString().padStart(2, "0");
}

const FALLBACK_CODEC_STRING = 'video/mp4; codecs="avc1.640033, mp4a.40.2"';

/**
 * Extract the exact MSE-compatible codec string from an fMP4 init segment.
 *
 * Navigates: moov -> trak -> mdia -> minf -> stbl -> stsd -> [sample_entry]
 * and reads codec configuration boxes (avcC, vpcC) to build the precise string.
 *
 * @returns A full MSE type string, e.g. `'video/mp4; codecs="avc1.640028, mp4a.40.2"'`
 */
export function extractCodecsFromInitSegment(initSegment: Uint8Array): string {
  const end = initSegment.byteLength;
  const moov = findBox(initSegment, 0, end, "moov");
  if (!moov) return FALLBACK_CODEC_STRING;

  const codecs: string[] = [];
  const moovStart = moov.offset + 8;
  const moovEnd = moov.offset + moov.size;

  // Iterate trak boxes inside moov
  const traks = readBoxes(initSegment, moovStart, moovEnd).filter((b) => b.type === "trak");

  for (const trak of traks) {
    const trakStart = trak.offset + 8;
    const trakEnd = trak.offset + trak.size;

    const mdia = findBox(initSegment, trakStart, trakEnd, "mdia");
    if (!mdia) continue;

    const minf = findBox(initSegment, mdia.offset + 8, mdia.offset + mdia.size, "minf");
    if (!minf) continue;

    const stbl = findBox(initSegment, minf.offset + 8, minf.offset + minf.size, "stbl");
    if (!stbl) continue;

    // stsd has 8 extra bytes (version + flags + entry_count) before child boxes
    const stsd = findBox(initSegment, stbl.offset + 8, stbl.offset + stbl.size, "stsd");
    if (!stsd) continue;

    const stsdChildStart = stsd.offset + 16; // 8 (box header) + 8 (version+flags+count)
    const stsdChildEnd = stsd.offset + stsd.size;
    const entries = readBoxes(initSegment, stsdChildStart, stsdChildEnd);

    for (const entry of entries) {
      if (entry.type === "avc1" || entry.type === "avc3") {
        // Visual sample entry: 86 bytes of fixed header, then child boxes
        const childStart = entry.offset + 86;
        const childEnd = entry.offset + entry.size;
        const avcC = findBox(initSegment, childStart, childEnd, "avcC");
        if (avcC) {
          const off = avcC.offset + 8; // skip box header
          // configurationVersion(1), profileIndication(1), profileCompatibility(1), levelIndication(1)
          const profile = initSegment[off + 1];
          const compat = initSegment[off + 2];
          const level = initSegment[off + 3];
          codecs.push(`avc1.${hex(profile)}${hex(compat)}${hex(level)}`);
        }
      } else if (entry.type === "hev1" || entry.type === "hvc1") {
        codecs.push("hev1.1.6.L93.B0"); // reasonable default for HEVC
      } else if (entry.type === "vp09") {
        const childStart = entry.offset + 86;
        const childEnd = entry.offset + entry.size;
        const vpcC = findBox(initSegment, childStart, childEnd, "vpcC");
        if (vpcC) {
          const off = vpcC.offset + 8; // skip box header
          // version(1), flags(3), profile(1), level(1), bitDepth+chroma(1), ...
          const vpcCProfile = initSegment[off + 4];
          const vpcCLevel = initSegment[off + 5];
          const bitDepthChroma = initSegment[off + 6];
          const bitDepth = (bitDepthChroma >> 4) & 0x0f;
          codecs.push(`vp09.${pad2(vpcCProfile)}.${pad2(vpcCLevel)}.${pad2(bitDepth)}`);
        }
      } else if (entry.type === "mp4a") {
        // Audio sample entry: just use mp4a.40.2 (AAC-LC) which covers most YouTube audio
        codecs.push("mp4a.40.2");
      } else if (entry.type === "Opus") {
        codecs.push("opus");
      }
    }
  }

  if (codecs.length === 0) {
    return FALLBACK_CODEC_STRING;
  }

  return `video/mp4; codecs="${codecs.join(", ")}"`;
}
