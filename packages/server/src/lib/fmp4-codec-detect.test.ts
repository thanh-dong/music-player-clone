import { describe, expect, it } from "bun:test";
import { extractCodecsFromInitSegment } from "./fmp4-codec-detect.js";

/**
 * Create a fake ISO BMFF box with the given 4-char type and payload.
 * The total box size = 8 (header) + payload.length.
 */
function makeBox(type: string, payload: Uint8Array = new Uint8Array(0)): Uint8Array {
  const totalSize = 8 + payload.length;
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
  // Payload
  buf.set(payload, 8);
  return buf;
}

/** Concatenate multiple Uint8Arrays. */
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

/**
 * Build a minimal avc1 sample entry with an avcC child box.
 * Visual sample entry fixed fields = 78 bytes (after 8-byte box header).
 * Total header before children = 86 bytes.
 */
function makeAvc1Entry(profile: number, compat: number, level: number): Uint8Array {
  // avcC payload: configVersion(1) + profile(1) + compat(1) + level(1) = 4 bytes minimum
  const avcCPayload = new Uint8Array([1, profile, compat, level]);
  const avcCBox = makeBox("avcC", avcCPayload);

  // 78 bytes of visual sample entry fixed fields (zeroed)
  const visualFields = new Uint8Array(78);
  const payload = concat(visualFields, avcCBox);
  return makeBox("avc1", payload);
}

/**
 * Build a minimal vp09 sample entry with a vpcC child box.
 * Visual sample entry fixed fields = 78 bytes (after 8-byte box header).
 */
function makeVp09Entry(profile: number, level: number, bitDepth: number): Uint8Array {
  // vpcC payload: version(1) + flags(3) + profile(1) + level(1) + bitDepth|chroma(1) + ...
  // bitDepthChroma byte: high 4 bits = bitDepth, low 4 bits = chroma
  const bitDepthChroma = ((bitDepth & 0x0f) << 4) | 0x01; // chroma = 1
  const vpcCPayload = new Uint8Array([1, 0, 0, 0, profile, level, bitDepthChroma, 0]);
  const vpcCBox = makeBox("vpcC", vpcCPayload);

  const visualFields = new Uint8Array(78);
  const payload = concat(visualFields, vpcCBox);
  return makeBox("vp09", payload);
}

/**
 * Build a minimal mp4a sample entry.
 * Audio sample entry fixed fields = 28 bytes (after 8-byte box header).
 */
function makeMp4aEntry(): Uint8Array {
  const audioFields = new Uint8Array(28);
  return makeBox("mp4a", audioFields);
}

/**
 * Build a minimal Opus sample entry.
 */
function makeOpusEntry(): Uint8Array {
  const audioFields = new Uint8Array(28);
  return makeBox("Opus", audioFields);
}

/**
 * Build a stsd box with the given sample entries.
 * stsd has 8 extra bytes after the box header: version(4) + entry_count(4).
 */
function makeStsd(...entries: Uint8Array[]): Uint8Array {
  const entryCount = entries.length;
  const header = new Uint8Array(8);
  // version + flags = 0
  // entry_count at offset 4
  header[4] = (entryCount >>> 24) & 0xff;
  header[5] = (entryCount >>> 16) & 0xff;
  header[6] = (entryCount >>> 8) & 0xff;
  header[7] = entryCount & 0xff;
  return makeBox("stsd", concat(header, ...entries));
}

/** Build a full init segment (ftyp + moov) with the given trak contents. */
function buildInitSegment(traks: Uint8Array[]): Uint8Array {
  const ftyp = makeBox("ftyp", new Uint8Array(8)); // minimal ftyp
  const moov = makeBox("moov", concat(...traks));
  return concat(ftyp, moov);
}

/** Build a trak box containing mdia -> minf -> stbl -> stsd with the given entries. */
function buildTrak(stsdEntries: Uint8Array[]): Uint8Array {
  const stsd = makeStsd(...stsdEntries);
  const stbl = makeBox("stbl", stsd);
  const minf = makeBox("minf", stbl);
  const mdia = makeBox("mdia", minf);
  return makeBox("trak", mdia);
}

describe("extractCodecsFromInitSegment", () => {
  it("extracts avc1 codec string from init segment with avc1+avcC", () => {
    // Profile High (0x64), constraint flags 0x00, level 4.0 (0x28)
    const videoTrak = buildTrak([makeAvc1Entry(0x64, 0x00, 0x28)]);
    const initSegment = buildInitSegment([videoTrak]);

    const result = extractCodecsFromInitSegment(initSegment);
    expect(result).toBe('video/mp4; codecs="avc1.640028"');
  });

  it("extracts mp4a.40.2 from init segment with mp4a entry", () => {
    const audioTrak = buildTrak([makeMp4aEntry()]);
    const initSegment = buildInitSegment([audioTrak]);

    const result = extractCodecsFromInitSegment(initSegment);
    expect(result).toBe('video/mp4; codecs="mp4a.40.2"');
  });

  it("extracts combined avc1 + mp4a codec string from two tracks", () => {
    const videoTrak = buildTrak([makeAvc1Entry(0x64, 0x00, 0x33)]);
    const audioTrak = buildTrak([makeMp4aEntry()]);
    const initSegment = buildInitSegment([videoTrak, audioTrak]);

    const result = extractCodecsFromInitSegment(initSegment);
    expect(result).toBe('video/mp4; codecs="avc1.640033, mp4a.40.2"');
  });

  it("extracts vp09 codec string from init segment with vp09+vpcC", () => {
    // Profile 0, level 31, bitDepth 8
    const videoTrak = buildTrak([makeVp09Entry(0, 31, 8)]);
    const initSegment = buildInitSegment([videoTrak]);

    const result = extractCodecsFromInitSegment(initSegment);
    expect(result).toBe('video/mp4; codecs="vp09.00.31.08"');
  });

  it("extracts combined vp09 + opus codec string from two tracks", () => {
    const videoTrak = buildTrak([makeVp09Entry(0, 31, 8)]);
    const audioTrak = buildTrak([makeOpusEntry()]);
    const initSegment = buildInitSegment([videoTrak, audioTrak]);

    const result = extractCodecsFromInitSegment(initSegment);
    expect(result).toBe('video/mp4; codecs="vp09.00.31.08, opus"');
  });

  it("returns fallback when no moov box is found", () => {
    const garbage = new Uint8Array([0x00, 0x01, 0x02, 0x03]);
    const result = extractCodecsFromInitSegment(garbage);
    expect(result).toBe('video/mp4; codecs="avc1.640033, mp4a.40.2"');
  });

  it("returns fallback when moov has no trak boxes", () => {
    const ftyp = makeBox("ftyp", new Uint8Array(8));
    const moov = makeBox("moov", new Uint8Array(0));
    const initSegment = concat(ftyp, moov);

    const result = extractCodecsFromInitSegment(initSegment);
    expect(result).toBe('video/mp4; codecs="avc1.640033, mp4a.40.2"');
  });

  it("extracts avc1 with constraint flags correctly", () => {
    // Profile High (0x64), constraint set1 (0xC0), level 5.1 (0x33)
    const videoTrak = buildTrak([makeAvc1Entry(0x64, 0xc0, 0x33)]);
    const initSegment = buildInitSegment([videoTrak]);

    const result = extractCodecsFromInitSegment(initSegment);
    expect(result).toBe('video/mp4; codecs="avc1.64C033"');
  });

  it("extracts vp09 with different profile/level/bitDepth values", () => {
    // Profile 2, level 51, bitDepth 10
    const videoTrak = buildTrak([makeVp09Entry(2, 51, 10)]);
    const initSegment = buildInitSegment([videoTrak]);

    const result = extractCodecsFromInitSegment(initSegment);
    expect(result).toBe('video/mp4; codecs="vp09.02.51.10"');
  });
});
