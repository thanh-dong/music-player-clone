import { describe, expect, it } from "bun:test";
import type { Fmp4SegmentType } from "./fmp4-parser.js";
import { Fmp4Parser } from "./fmp4-parser.js";

/**
 * Create a fake ISO BMFF box with the given 4-char type and payload size.
 * The total box size = 8 (header) + payloadSize.
 * The payload is filled with 0xAA bytes (arbitrary filler).
 */
function makeBox(type: string, payloadSize: number): Uint8Array {
  const totalSize = 8 + payloadSize;
  const buf = new Uint8Array(totalSize);
  // Big-endian uint32 size
  buf[0] = (totalSize >>> 24) & 0xff;
  buf[1] = (totalSize >>> 16) & 0xff;
  buf[2] = (totalSize >>> 8) & 0xff;
  buf[3] = totalSize & 0xff;
  // ASCII type
  buf[4] = type.charCodeAt(0);
  buf[5] = type.charCodeAt(1);
  buf[6] = type.charCodeAt(2);
  buf[7] = type.charCodeAt(3);
  // Fill payload
  for (let i = 8; i < totalSize; i++) {
    buf[i] = 0xaa;
  }
  return buf;
}

/**
 * Concatenate multiple Uint8Arrays.
 */
function concat(...arrays: Uint8Array[]): Uint8Array {
  const totalLength = arrays.reduce((sum, a) => sum + a.length, 0);
  const result = new Uint8Array(totalLength);
  let offset = 0;
  for (const arr of arrays) {
    result.set(arr, offset);
    offset += arr.length;
  }
  return result;
}

describe("Fmp4Parser", () => {
  it("emits init segment from ftyp + moov", () => {
    const parser = new Fmp4Parser();
    const segments: Array<{ type: Fmp4SegmentType; data: ArrayBuffer }> = [];
    parser.onSegment = (type, data) => {
      segments.push({ type, data });
    };

    const ftyp = makeBox("ftyp", 16);
    const moov = makeBox("moov", 64);
    const moof = makeBox("moof", 32);
    const mdat = makeBox("mdat", 128);

    // Push all at once — init should be emitted when moof is encountered
    parser.push(concat(ftyp, moov, moof, mdat));

    expect(segments.length).toBe(2);

    // First segment is init (ftyp + moov)
    expect(segments[0].type).toBe("init");
    expect(segments[0].data.byteLength).toBe(ftyp.length + moov.length);

    // Verify the init segment contains the correct bytes
    const initBytes = new Uint8Array(segments[0].data);
    expect(new Uint8Array(initBytes.slice(0, ftyp.length))).toEqual(new Uint8Array(ftyp));
    expect(new Uint8Array(initBytes.slice(ftyp.length))).toEqual(new Uint8Array(moov));

    // Second segment is media (moof + mdat)
    expect(segments[1].type).toBe("media");
    expect(segments[1].data.byteLength).toBe(moof.length + mdat.length);
  });

  it("emits media segments from moof + mdat pairs", () => {
    const parser = new Fmp4Parser();
    const segments: Array<{ type: Fmp4SegmentType; data: ArrayBuffer }> = [];
    parser.onSegment = (type, data) => {
      segments.push({ type, data });
    };

    const ftyp = makeBox("ftyp", 8);
    const moov = makeBox("moov", 32);
    const moof1 = makeBox("moof", 20);
    const mdat1 = makeBox("mdat", 100);
    const moof2 = makeBox("moof", 24);
    const mdat2 = makeBox("mdat", 200);

    parser.push(concat(ftyp, moov, moof1, mdat1, moof2, mdat2));

    // init + 2 media segments
    expect(segments.length).toBe(3);
    expect(segments[0].type).toBe("init");
    expect(segments[1].type).toBe("media");
    expect(segments[1].data.byteLength).toBe(moof1.length + mdat1.length);
    expect(segments[2].type).toBe("media");
    expect(segments[2].data.byteLength).toBe(moof2.length + mdat2.length);
  });

  it("handles data split across multiple push() calls", () => {
    const parser = new Fmp4Parser();
    const segments: Array<{ type: Fmp4SegmentType; data: ArrayBuffer }> = [];
    parser.onSegment = (type, data) => {
      segments.push({ type, data });
    };

    const ftyp = makeBox("ftyp", 8);
    const moov = makeBox("moov", 32);
    const moof = makeBox("moof", 16);
    const mdat = makeBox("mdat", 64);

    const all = concat(ftyp, moov, moof, mdat);

    // Split data at various arbitrary points to simulate streaming
    const splitPoint1 = 5; // mid-ftyp header
    const splitPoint2 = ftyp.length + 20; // mid-moov
    const splitPoint3 = ftyp.length + moov.length + moof.length + 4; // mid-mdat header

    parser.push(all.slice(0, splitPoint1));
    expect(segments.length).toBe(0); // not enough data yet

    parser.push(all.slice(splitPoint1, splitPoint2));
    expect(segments.length).toBe(0); // ftyp parsed, moov incomplete

    parser.push(all.slice(splitPoint2, splitPoint3));
    // ftyp + moov complete, moof complete, init emitted; mdat header incomplete
    expect(segments.length).toBe(1);
    expect(segments[0].type).toBe("init");

    parser.push(all.slice(splitPoint3));
    // mdat now complete, media segment emitted
    expect(segments.length).toBe(2);
    expect(segments[1].type).toBe("media");
    expect(segments[1].data.byteLength).toBe(moof.length + mdat.length);
  });

  it("reset() clears all state", () => {
    const parser = new Fmp4Parser();
    const segments: Array<{ type: Fmp4SegmentType; data: ArrayBuffer }> = [];
    parser.onSegment = (type, data) => {
      segments.push({ type, data });
    };

    const ftyp = makeBox("ftyp", 8);
    const moov = makeBox("moov", 32);
    const moof = makeBox("moof", 16);
    const mdat = makeBox("mdat", 64);

    // Push init + one media segment
    parser.push(concat(ftyp, moov, moof, mdat));
    expect(segments.length).toBe(2);

    // Reset and push a fresh stream
    segments.length = 0;
    parser.reset();

    const ftyp2 = makeBox("ftyp", 12);
    const moov2 = makeBox("moov", 48);
    const moof2 = makeBox("moof", 20);
    const mdat2 = makeBox("mdat", 80);

    parser.push(concat(ftyp2, moov2, moof2, mdat2));

    // Should emit a new init and a new media segment
    expect(segments.length).toBe(2);
    expect(segments[0].type).toBe("init");
    expect(segments[0].data.byteLength).toBe(ftyp2.length + moov2.length);
    expect(segments[1].type).toBe("media");
    expect(segments[1].data.byteLength).toBe(moof2.length + mdat2.length);
  });

  it("handles box with minimum valid size (8 bytes, no payload)", () => {
    const parser = new Fmp4Parser();
    const segments: Array<{ type: Fmp4SegmentType; data: ArrayBuffer }> = [];
    parser.onSegment = (type, data) => {
      segments.push({ type, data });
    };

    const ftyp = makeBox("ftyp", 0);
    const moov = makeBox("moov", 0);
    const moof = makeBox("moof", 0);
    const mdat = makeBox("mdat", 0);

    parser.push(concat(ftyp, moov, moof, mdat));

    expect(segments.length).toBe(2);
    expect(segments[0].type).toBe("init");
    expect(segments[0].data.byteLength).toBe(16); // 8 + 8
    expect(segments[1].type).toBe("media");
    expect(segments[1].data.byteLength).toBe(16); // 8 + 8
  });
});
