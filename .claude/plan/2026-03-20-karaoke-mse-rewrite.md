# Karaoke Video Streaming: Socket.IO fMP4 + MSE Rewrite

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** Replace HLS file-based karaoke video streaming with Socket.IO-pushed fMP4 segments + MediaSource Extensions for sub-second client sync.

**Architecture:** Server pipes FFmpeg fMP4 output to stdout instead of writing HLS segments to disk. An in-memory segment buffer accumulates init segment + media segments. Socket.IO pushes each segment as a binary event to all clients simultaneously. Clients use the MSE `SourceBuffer` API to append segments in order. Late joiners receive all buffered segments on connect and seek to `(Date.now() - startedAt) / 1000`. No auto-seek, no drift correction — clients play at 1x and stay naturally synced. Manual "Sync" button available on demand.

**Tech Stack:** FFmpeg (fMP4 fragmented output to pipe), Socket.IO (binary events), MediaSource Extensions (client-side), Bun runtime (server)

---

## Architecture Overview

### Current Flow (HLS — being replaced)

```
yt-dlp → CDN URLs → FFmpeg → HLS fMP4 segments on disk → HTTP GET per client
                                    ↓
                        hls.js polls playlist.m3u8
                        Each client fetches segments independently
                        → 3-18s sync variance
```

### New Flow (Socket.IO + MSE)

```
yt-dlp → CDN URLs → FFmpeg -f mp4 -movflags frag_keyframe+empty_moov → pipe:1 (stdout)
                                    ↓
                     Server reads stdout chunks
                     Detects fMP4 box boundaries (moof+mdat = segment)
                     Buffers init (ftyp+moov) + all segments in memory
                                    ↓
                     Socket.IO binary emit to ALL clients simultaneously
                     "video:init"  → init segment (once)
                     "video:segment" → each media segment (ongoing)
                                    ↓
                     Client: MediaSource → SourceBuffer.appendBuffer()
                     Late joiner: receives init + all past segments, seeks to elapsed
```

### Why This Works for Sync

1. **Server pushes to all clients at the same instant** — no per-client fetch timing variance
2. **All clients start from segment 0** — same data, same order
3. **`startedAt` timestamp** — authoritative clock for late joiners
4. **No live edge chasing** — video plays from t=0, not "9s behind live edge"
5. **No auto-seek/drift correction** — 1x playback rate, natural sync

### Key Design Decisions

- **fMP4 fragmented output** (not HLS): `-f mp4 -movflags frag_keyframe+empty_moov+default_base_moof` produces a single fMP4 stream to stdout with the moov atom at the start (no seek needed) and each keyframe starting a new fragment
- **Socket.IO binary events** (not HTTP streaming): Socket.IO already in use, supports binary natively via WebSocket, delivers to all clients simultaneously
- **Keep yt-dlp extraction unchanged**: same CDN URL extraction, same fallback strategy, same cookie handling
- **Keep `-c:v copy -c:a copy`**: no transcoding, same codec requirements
- **Keep `-re` flag**: real-time read pacing prevents memory blowup from fast CDN reads
- **Memory buffer limit**: cap at ~200MB per session (typical 5-min 1080p video ≈ 50-80MB), discard if exceeded
- **Init segment detection**: fMP4 starts with `ftyp` box → `moov` box → then `moof`+`mdat` pairs. Parse box headers (8 bytes: size + type) to split the stream

### fMP4 Box Parsing

FFmpeg's fMP4 output with `frag_keyframe+empty_moov+default_base_moof` produces:

```
[ftyp][moov]  ← init segment (small, ~1KB, sent once per session)
[moof][mdat]  ← media segment 1 (one per keyframe, ~100KB-1MB)
[moof][mdat]  ← media segment 2
...
```

Each box has a fixed 8-byte header: `[4 bytes: size (big-endian uint32)][4 bytes: type (ASCII)]`.

The server parser:
1. Reads FFmpeg stdout into a growing buffer
2. Parses box boundaries from the 8-byte headers
3. Groups `ftyp`+`moov` as the init segment
4. Groups each `moof`+`mdat` pair as a media segment
5. Pushes each complete segment to clients via Socket.IO

---

## File Change Map

### Server — New Files
| File | Purpose |
|------|---------|
| `packages/server/src/lib/fmp4-parser.ts` | Parse fMP4 box boundaries from FFmpeg stdout stream |
| `packages/server/src/lib/video-clients.ts` | In-memory segment buffer + Socket.IO push to clients |

### Server — Modified Files
| File | Changes |
|------|---------|
| `packages/server/src/lib/video-pipeline.ts` | Change FFmpeg args from HLS to fMP4 stdout; remove HLS dir creation |
| `packages/server/src/lib/video-streaming.ts` | Replace HLS polling/serving with fMP4 segment push; remove retained sessions |
| `packages/server/src/lib/broadcast.ts` | Add `broadcastVideoInit` + `broadcastVideoSegment` binary emitters |
| `packages/server/src/lib/io.ts` | Send buffered segments to late-joining sockets |
| `packages/server/src/routes/video.ts` | Remove HLS file-serving routes (entire file gutted) |
| `packages/shared/src/types.ts` | Add `VIDEO_INIT` + `VIDEO_SEGMENT` socket events; update `VideoReadyPayload` |
| `packages/shared/src/constants.ts` | Add `VIDEO_SEGMENT_BUFFER_MAX_BYTES` constant |

### Client — Modified Files
| File | Changes |
|------|---------|
| `packages/web/src/components/KaraokeOverlay.tsx` | Replace hls.js with MSE SourceBuffer; remove all HLS config/sync logic |
| `packages/web/src/lib/karaoke-mode-store.ts` | Listen for new `video:init` + `video:segment` events |
| `packages/web/src/lib/karaoke-sync.ts` | Simplify to just `computeSyncTarget(startedAtMs)` |

### Files Removed
| File | Reason |
|------|--------|
| `hls.js` dependency | No longer needed (remove from package.json) |
| HLS temp dirs (`/tmp/karaoke-hls/`) | No disk I/O |

---

## Task Breakdown

### Task 1: Shared Types — New Socket Events + Constants

**Files:**
- Modify: `packages/shared/src/types.ts` (SocketEvent + SocketEventMap)
- Modify: `packages/shared/src/constants.ts`

**Step 1: Add socket events to shared types**

In `packages/shared/src/types.ts`, add to the `SocketEvent` const (before the closing `} as const`):

```typescript
  VIDEO_INIT: "video:init",
  VIDEO_SEGMENT: "video:segment",
```

Add to `SocketEventMap`:

```typescript
  [SocketEvent.VIDEO_INIT]: (data: ArrayBuffer) => void;
  [SocketEvent.VIDEO_SEGMENT]: (data: ArrayBuffer, index: number) => void;
```

**Step 2: Add constants**

In `packages/shared/src/constants.ts`:

```typescript
/** Maximum total bytes buffered in memory per video session (200MB) */
export const VIDEO_SEGMENT_BUFFER_MAX_BYTES = 200 * 1024 * 1024;

/** Minimum bytes of media data buffered before broadcasting video:ready (3 segments ≈ 6-9s) */
export const VIDEO_PREBUFFER_SEGMENT_COUNT = 3;
```

**Step 3: Type-check**

Run: `pnpm -r typecheck`
Expected: PASS

**Step 4: Commit**

```bash
git add packages/shared/src/types.ts packages/shared/src/constants.ts
git commit -m "feat(shared): add VIDEO_INIT and VIDEO_SEGMENT socket events for MSE streaming"
```

---

### Task 2: Server — fMP4 Box Parser

**Files:**
- Create: `packages/server/src/lib/fmp4-parser.ts`
- Create: `packages/server/src/lib/fmp4-parser.test.ts`

**Context:** FFmpeg with `-f mp4 -movflags frag_keyframe+empty_moov+default_base_moof` outputs a stream of ISO BMFF boxes. Each box has an 8-byte header: 4 bytes big-endian size (includes the 8-byte header) + 4 bytes ASCII type. The parser must accumulate stdout chunks and emit complete boxes, grouping them into init segment (`ftyp`+`moov`) and media segments (`moof`+`mdat` pairs).

**Step 1: Write the failing test**

```typescript
// packages/server/src/lib/fmp4-parser.test.ts
import { describe, expect, it } from "bun:test";
import { Fmp4Parser } from "./fmp4-parser.js";

/** Build a fake fMP4 box with the given 4-char type and payload size. */
function makeBox(type: string, payloadSize: number): Uint8Array {
  const totalSize = 8 + payloadSize;
  const buf = new Uint8Array(totalSize);
  const view = new DataView(buf.buffer);
  view.setUint32(0, totalSize); // big-endian size
  buf.set(new TextEncoder().encode(type), 4);
  // Fill payload with 0xAA for visibility
  buf.fill(0xaa, 8);
  return buf;
}

describe("Fmp4Parser", () => {
  it("emits init segment from ftyp+moov", () => {
    const parser = new Fmp4Parser();
    const segments: { type: "init" | "media"; data: Uint8Array }[] = [];
    parser.onSegment = (type, data) => segments.push({ type, data: new Uint8Array(data) });

    const ftyp = makeBox("ftyp", 16);
    const moov = makeBox("moov", 32);
    parser.push(new Uint8Array([...ftyp, ...moov]));

    expect(segments).toHaveLength(1);
    expect(segments[0].type).toBe("init");
    expect(segments[0].data.byteLength).toBe(ftyp.byteLength + moov.byteLength);
  });

  it("emits media segments from moof+mdat pairs", () => {
    const parser = new Fmp4Parser();
    const segments: { type: "init" | "media"; data: Uint8Array }[] = [];
    parser.onSegment = (type, data) => segments.push({ type, data: new Uint8Array(data) });

    // Feed init first
    parser.push(new Uint8Array([...makeBox("ftyp", 8), ...makeBox("moov", 8)]));

    // Feed two media segments
    const moof1 = makeBox("moof", 24);
    const mdat1 = makeBox("mdat", 100);
    const moof2 = makeBox("moof", 24);
    const mdat2 = makeBox("mdat", 200);
    parser.push(new Uint8Array([...moof1, ...mdat1, ...moof2, ...mdat2]));

    // init + 2 media
    expect(segments).toHaveLength(3);
    expect(segments[1].type).toBe("media");
    expect(segments[1].data.byteLength).toBe(moof1.byteLength + mdat1.byteLength);
    expect(segments[2].type).toBe("media");
    expect(segments[2].data.byteLength).toBe(moof2.byteLength + mdat2.byteLength);
  });

  it("handles data split across multiple push calls", () => {
    const parser = new Fmp4Parser();
    const segments: { type: "init" | "media"; data: Uint8Array }[] = [];
    parser.onSegment = (type, data) => segments.push({ type, data: new Uint8Array(data) });

    const ftyp = makeBox("ftyp", 8);
    const moov = makeBox("moov", 8);
    const full = new Uint8Array([...ftyp, ...moov]);

    // Split in the middle of the moov box
    const splitAt = ftyp.byteLength + 4; // mid-header of moov
    parser.push(full.slice(0, splitAt));
    expect(segments).toHaveLength(0); // Not enough data yet

    parser.push(full.slice(splitAt));
    expect(segments).toHaveLength(1);
    expect(segments[0].type).toBe("init");
  });

  it("reset clears all state", () => {
    const parser = new Fmp4Parser();
    const segments: { type: "init" | "media"; data: Uint8Array }[] = [];
    parser.onSegment = (type, data) => segments.push({ type, data: new Uint8Array(data) });

    parser.push(makeBox("ftyp", 8));
    parser.reset();
    // After reset, parser should expect init again
    parser.push(new Uint8Array([...makeBox("ftyp", 8), ...makeBox("moov", 8)]));
    expect(segments).toHaveLength(1);
    expect(segments[0].type).toBe("init");
  });
});
```

**Step 2: Run test to verify it fails**

Run: `pnpm test:server -- --filter fmp4-parser`
Expected: FAIL (module not found)

**Step 3: Implement the parser**

```typescript
// packages/server/src/lib/fmp4-parser.ts

/**
 * Streaming parser for fragmented MP4 (fMP4) output from FFmpeg.
 *
 * FFmpeg with `-f mp4 -movflags frag_keyframe+empty_moov+default_base_moof`
 * outputs ISO BMFF boxes: [ftyp][moov] (init), then [moof][mdat] pairs (media).
 *
 * Each box has an 8-byte header:
 *   - bytes 0-3: uint32 big-endian total size (including the 8-byte header)
 *   - bytes 4-7: 4-char ASCII type (e.g. "ftyp", "moov", "moof", "mdat")
 *
 * The parser accumulates FFmpeg stdout chunks and emits complete segments:
 *   - "init": ftyp + moov concatenated (sent once to each client)
 *   - "media": each moof + mdat pair (pushed to all clients per fragment)
 */

const BOX_HEADER_SIZE = 8;

type SegmentType = "init" | "media";

export class Fmp4Parser {
  private buffer: Uint8Array = new Uint8Array(0);
  private initEmitted = false;
  private pendingMoof: Uint8Array | null = null;
  private initAccumulator: Uint8Array[] = [];

  /** Called when a complete segment is ready. Override this. */
  onSegment: ((type: SegmentType, data: ArrayBuffer) => void) | null = null;

  /** Feed raw bytes from FFmpeg stdout. */
  push(chunk: Uint8Array): void {
    this.buffer = concat(this.buffer, chunk);
    this.drain();
  }

  /** Reset all state (for song change). */
  reset(): void {
    this.buffer = new Uint8Array(0);
    this.initEmitted = false;
    this.pendingMoof = null;
    this.initAccumulator = [];
  }

  private drain(): void {
    while (this.buffer.byteLength >= BOX_HEADER_SIZE) {
      const view = new DataView(
        this.buffer.buffer,
        this.buffer.byteOffset,
        this.buffer.byteLength,
      );
      const boxSize = view.getUint32(0);

      // Safety: box size must be at least the header size
      if (boxSize < BOX_HEADER_SIZE) {
        console.error(`[fmp4-parser] Invalid box size ${boxSize}, resetting`);
        this.reset();
        return;
      }

      // Not enough data for the full box yet — wait for more
      if (this.buffer.byteLength < boxSize) return;

      const boxType = String.fromCharCode(
        this.buffer[4],
        this.buffer[5],
        this.buffer[6],
        this.buffer[7],
      );
      const boxData = this.buffer.slice(0, boxSize);
      this.buffer = this.buffer.slice(boxSize);

      this.handleBox(boxType, boxData);
    }
  }

  private handleBox(type: string, data: Uint8Array): void {
    if (!this.initEmitted) {
      // Accumulate init boxes (ftyp, moov, and any other pre-moof boxes)
      if (type === "moof") {
        // Init phase done — emit accumulated init segment
        this.emitInit();
        // This moof starts the first media segment
        this.pendingMoof = data;
      } else {
        this.initAccumulator.push(data);
      }
      return;
    }

    // Post-init: expect moof/mdat pairs
    if (type === "moof") {
      // If we had a pending moof without its mdat, emit it solo (shouldn't happen)
      if (this.pendingMoof) {
        this.emit("media", this.pendingMoof);
      }
      this.pendingMoof = data;
    } else if (type === "mdat" && this.pendingMoof) {
      // Complete media segment: moof + mdat
      const segment = concat(this.pendingMoof, data);
      this.pendingMoof = null;
      this.emit("media", segment);
    }
    // Ignore other box types (e.g. sidx, free)
  }

  private emitInit(): void {
    if (this.initAccumulator.length === 0) return;
    const totalSize = this.initAccumulator.reduce((sum, b) => sum + b.byteLength, 0);
    const init = new Uint8Array(totalSize);
    let offset = 0;
    for (const part of this.initAccumulator) {
      init.set(part, offset);
      offset += part.byteLength;
    }
    this.initAccumulator = [];
    this.initEmitted = true;
    this.emit("init", init);
  }

  private emit(type: SegmentType, data: Uint8Array): void {
    this.onSegment?.(type, data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength));
  }
}

function concat(a: Uint8Array, b: Uint8Array): Uint8Array {
  const result = new Uint8Array(a.byteLength + b.byteLength);
  result.set(a, 0);
  result.set(b, a.byteLength);
  return result;
}
```

**Step 4: Run test**

Run: `pnpm test:server -- --filter fmp4-parser`
Expected: PASS

**Step 5: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`

**Step 6: Commit**

```bash
git add packages/server/src/lib/fmp4-parser.ts packages/server/src/lib/fmp4-parser.test.ts
git commit -m "feat(server): add fMP4 box parser for streaming FFmpeg output"
```

---

### Task 3: Server — Video Client Buffer (Segment Store + Socket.IO Push)

**Files:**
- Create: `packages/server/src/lib/video-clients.ts`
- Create: `packages/server/src/lib/video-clients.test.ts`

**Context:** This module manages the in-memory segment buffer and pushes segments to clients via Socket.IO. It replaces the HLS disk-based approach. Pattern inspired by `audio-clients.ts` (prebuffer + broadcast), but uses Socket.IO binary events instead of HTTP streaming.

**Step 1: Write the failing test**

```typescript
// packages/server/src/lib/video-clients.test.ts
import { afterEach, describe, expect, it, mock } from "bun:test";
import {
  getVideoBuffer,
  pushInitSegment,
  pushMediaSegment,
  resetVideoBuffer,
} from "./video-clients.js";

// Mock broadcast module — we just verify calls
const mockBroadcastVideoInit = mock((_data: ArrayBuffer) => {});
const mockBroadcastVideoSegment = mock((_data: ArrayBuffer, _index: number) => {});

mock.module("./broadcast.js", () => ({
  broadcastVideoInit: mockBroadcastVideoInit,
  broadcastVideoSegment: mockBroadcastVideoSegment,
}));

describe("video-clients", () => {
  afterEach(() => {
    resetVideoBuffer();
    mockBroadcastVideoInit.mockClear();
    mockBroadcastVideoSegment.mockClear();
  });

  it("stores init segment and broadcasts it", () => {
    const init = new ArrayBuffer(64);
    pushInitSegment(init);

    expect(mockBroadcastVideoInit).toHaveBeenCalledTimes(1);
    const buffer = getVideoBuffer();
    expect(buffer.initSegment).not.toBeNull();
    expect(buffer.initSegment!.byteLength).toBe(64);
  });

  it("stores media segments and broadcasts them with sequential index", () => {
    pushInitSegment(new ArrayBuffer(32));

    const seg1 = new ArrayBuffer(100);
    const seg2 = new ArrayBuffer(200);
    pushMediaSegment(seg1);
    pushMediaSegment(seg2);

    expect(mockBroadcastVideoSegment).toHaveBeenCalledTimes(2);
    // Second call should have index=1
    expect(mockBroadcastVideoSegment.mock.calls[1][1]).toBe(1);

    const buffer = getVideoBuffer();
    expect(buffer.segments).toHaveLength(2);
    expect(buffer.totalBytes).toBe(32 + 100 + 200);
  });

  it("returns prebufferReady once threshold is met", () => {
    pushInitSegment(new ArrayBuffer(32));

    // Default VIDEO_PREBUFFER_SEGMENT_COUNT = 3
    let ready = pushMediaSegment(new ArrayBuffer(100));
    expect(ready.prebufferReady).toBe(false);
    ready = pushMediaSegment(new ArrayBuffer(100));
    expect(ready.prebufferReady).toBe(false);
    ready = pushMediaSegment(new ArrayBuffer(100));
    expect(ready.prebufferReady).toBe(true);
    // Subsequent segments should not re-trigger
    ready = pushMediaSegment(new ArrayBuffer(100));
    expect(ready.prebufferReady).toBe(false);
  });

  it("reset clears all state", () => {
    pushInitSegment(new ArrayBuffer(32));
    pushMediaSegment(new ArrayBuffer(100));

    resetVideoBuffer();

    const buffer = getVideoBuffer();
    expect(buffer.initSegment).toBeNull();
    expect(buffer.segments).toHaveLength(0);
    expect(buffer.totalBytes).toBe(0);
  });
});
```

**Step 2: Run test to verify it fails**

Run: `pnpm test:server -- --filter video-clients`
Expected: FAIL

**Step 3: Implement**

```typescript
// packages/server/src/lib/video-clients.ts

/**
 * In-memory segment buffer for fMP4 video streaming.
 *
 * Replaces the HLS disk-based approach. Stores the init segment (ftyp+moov)
 * and all media segments (moof+mdat) in memory. Pushes each segment to all
 * connected clients via Socket.IO binary events.
 *
 * Late-joining clients receive the full buffer (init + all segments) on connect.
 * They then seek to the elapsed position using the startedAt timestamp.
 */

import {
  VIDEO_PREBUFFER_SEGMENT_COUNT,
  VIDEO_SEGMENT_BUFFER_MAX_BYTES,
} from "@music-player/shared";
import { broadcastVideoInit, broadcastVideoSegment } from "./broadcast.js";

interface VideoBuffer {
  initSegment: ArrayBuffer | null;
  segments: ArrayBuffer[];
  totalBytes: number;
  prebufferDone: boolean;
  segmentIndex: number;
}

let buffer: VideoBuffer = {
  initSegment: null,
  segments: [],
  totalBytes: 0,
  prebufferDone: false,
  segmentIndex: 0,
};

export interface PushSegmentResult {
  prebufferReady: boolean;
}

/** Store and broadcast the init segment (ftyp+moov). */
export function pushInitSegment(data: ArrayBuffer): void {
  buffer.initSegment = data;
  buffer.totalBytes += data.byteLength;
  broadcastVideoInit(data);
}

/** Store and broadcast a media segment (moof+mdat). Returns whether prebuffer threshold was just met. */
export function pushMediaSegment(data: ArrayBuffer): PushSegmentResult {
  if (buffer.totalBytes + data.byteLength > VIDEO_SEGMENT_BUFFER_MAX_BYTES) {
    console.warn(
      `[video-clients] Buffer limit reached (${buffer.totalBytes} + ${data.byteLength} > ${VIDEO_SEGMENT_BUFFER_MAX_BYTES}), dropping segment`,
    );
    return { prebufferReady: false };
  }

  const index = buffer.segmentIndex;
  buffer.segments.push(data);
  buffer.totalBytes += data.byteLength;
  buffer.segmentIndex += 1;

  broadcastVideoSegment(data, index);

  if (!buffer.prebufferDone && buffer.segments.length >= VIDEO_PREBUFFER_SEGMENT_COUNT) {
    buffer.prebufferDone = true;
    return { prebufferReady: true };
  }

  return { prebufferReady: false };
}

/** Get the current buffer state. Used by io.ts for late-joining clients. */
export function getVideoBuffer(): Readonly<VideoBuffer> {
  return buffer;
}

/** Is the prebuffer ready (enough segments to start playback)? */
export function isVideoPrebufferReady(): boolean {
  return buffer.prebufferDone;
}

/** Reset buffer for a new song or when karaoke is disabled. */
export function resetVideoBuffer(): void {
  buffer = {
    initSegment: null,
    segments: [],
    totalBytes: 0,
    prebufferDone: false,
    segmentIndex: 0,
  };
}
```

**Step 4: Run test**

Run: `pnpm test:server -- --filter video-clients`
Expected: PASS

**Step 5: Type-check + lint**

Run: `pnpm -r typecheck && pnpm lint`

**Step 6: Commit**

```bash
git add packages/server/src/lib/video-clients.ts packages/server/src/lib/video-clients.test.ts
git commit -m "feat(server): add in-memory fMP4 segment buffer with Socket.IO push"
```

---

### Task 4: Server — Broadcast Functions for Video Binary Events

**Files:**
- Modify: `packages/server/src/lib/broadcast.ts`

**Context:** Add two new broadcast functions that emit binary data via Socket.IO. These are called by `video-clients.ts` when segments arrive and by `io.ts` for late joiners.

**Step 1: Add broadcast functions**

At the end of `broadcast.ts` (after the existing `broadcastVideoReady` function), add:

```typescript
export function broadcastVideoInit(data: ArrayBuffer): void {
  io.emit(SocketEvent.VIDEO_INIT, data);
}

export function broadcastVideoSegment(data: ArrayBuffer, index: number): void {
  io.emit(SocketEvent.VIDEO_SEGMENT, data, index);
}
```

Note: The `SocketEvent.VIDEO_INIT` and `SocketEvent.VIDEO_SEGMENT` were added in Task 1. The `SocketEventMap` typing ensures Socket.IO knows these carry `ArrayBuffer` payloads.

**Step 2: Type-check**

Run: `pnpm -r typecheck`
Expected: PASS

**Step 3: Commit**

```bash
git add packages/server/src/lib/broadcast.ts
git commit -m "feat(server): add broadcastVideoInit and broadcastVideoSegment"
```

---

### Task 5: Server — Rewrite Video Pipeline (FFmpeg → fMP4 stdout)

**Files:**
- Modify: `packages/server/src/lib/video-pipeline.ts`

**Context:** Change FFmpeg output from HLS segments on disk to fragmented MP4 on stdout. Remove HLS directory creation. The `VideoPipeline` interface changes: `outputDir` and `playlistPath` are removed; `stdout` (async iterable of chunks) is added.

**Step 1: Update VideoPipeline interface and FFmpeg args**

The new `VideoPipeline` interface:

```typescript
export interface VideoPipeline {
  sessionId: string;
  stdout: ReadableStream<Uint8Array>;
  kill: () => void;
  exited: Promise<number>;
}
```

Replace the `createVideoPipeline` function. Key changes:
- Remove: `mkdir`, `outputDir`, `playlistPath`, HLS-specific FFmpeg args
- Add: `-f mp4 -movflags frag_keyframe+empty_moov+default_base_moof` to produce fMP4 to stdout
- Keep: `-re`, input args (reconnect + CDN URLs), codec args (`-c:v copy -c:a copy`)
- Output: `pipe:1` (stdout) instead of `playlistPath`

New FFmpeg args:

```typescript
const ffmpegArgs = [
  "-hide_banner",
  "-loglevel",
  "warning",
  "-re",
  ...getFfmpegInputArgs(streams),
  ...getFfmpegCodecArgs(),
  "-f",
  "mp4",
  "-movflags",
  "frag_keyframe+empty_moov+default_base_moof",
  "pipe:1",
];
```

Spawn with `stdout: "pipe"` instead of `"ignore"`.

Remove: `HLS_BASE_DIR` constant, `mkdir` import.

**Step 2: Update video-pipeline.test.ts**

Update tests that reference `outputDir` or `playlistPath` — they should now reference `stdout`. The `getYtDlpAttempts`, `parseDirectStreamUrls`, `getFfmpegInputArgs`, `getFfmpegCodecArgs` tests are unchanged.

**Step 3: Type-check + lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: Type errors in `video-streaming.ts` (references old interface) — that's OK, we fix it in Task 6.

**Step 4: Commit**

```bash
git add packages/server/src/lib/video-pipeline.ts packages/server/src/lib/video-pipeline.test.ts
git commit -m "feat(server): change video pipeline from HLS file output to fMP4 stdout"
```

---

### Task 6: Server — Rewrite Video Streaming (fMP4 Segment Push)

**Files:**
- Modify: `packages/server/src/lib/video-streaming.ts`

**Context:** This is the biggest server change. Replace HLS polling/retained sessions with fMP4 parsing and segment pushing. The `waitAndBroadcastReady` function becomes `streamVideoSegments` — reads FFmpeg stdout, feeds the fMP4 parser, and waits for prebuffer before emitting `video:ready`.

**Step 1: Remove HLS-specific code**

Remove these entirely:
- `RetainedVideoSession` interface
- `retainedSessions` Map
- `retainSession()` function
- `pollForFile()` function
- `cleanupHlsDir()` function
- `getHlsDir()` export
- `VIDEO_PREBUFFER_DRAIN_MS` constant
- All references to `pipeline.outputDir` and `pipeline.playlistPath`

**Step 2: Update VideoSession interface**

```typescript
interface VideoSession {
  sessionId: string;
  youtubeId: string;
  pipeline: VideoPipeline;
  parser: Fmp4Parser;
}
```

**Step 3: Add imports**

```typescript
import { Fmp4Parser } from "./fmp4-parser.js";
import {
  getVideoBuffer,
  isVideoPrebufferReady,
  pushInitSegment,
  pushMediaSegment,
  resetVideoBuffer,
} from "./video-clients.js";
```

**Step 4: Replace `waitAndBroadcastReady` with `streamVideoSegments`**

```typescript
async function streamVideoSegments(
  pipeline: VideoPipeline,
  youtubeId: string,
  parser: Fmp4Parser,
): Promise<void> {
  // Wire parser callbacks to video-clients buffer
  parser.onSegment = (type, data) => {
    if (!isKaraokeModeActive() || activeSession?.youtubeId !== youtubeId) return;

    if (type === "init") {
      pushInitSegment(data);
      console.log(`[video-streaming] Init segment received (${data.byteLength} bytes)`);
    } else {
      const { prebufferReady } = pushMediaSegment(data);
      if (prebufferReady) {
        // Enough segments buffered — tell clients playback can begin
        const readyPayload: VideoReadyPayload = {
          startedAt: Date.now(),
          seekOffset: 0,
          sessionId: activeSession?.sessionId ?? "",
        };
        lastVideoReadyPayload = readyPayload;
        broadcastVideoReady(readyPayload);
        console.log(`[video-streaming] video:ready emitted for ${youtubeId}`);
      }
    }
  };

  // Read FFmpeg stdout and feed chunks to the parser
  try {
    for await (const chunk of pipeline.stdout) {
      if (!isKaraokeModeActive() || activeSession?.youtubeId !== youtubeId) break;
      parser.push(chunk);
    }
  } catch (error) {
    console.error(`[video-streaming] Error reading FFmpeg stdout for ${youtubeId}:`, error);
  }

  // FFmpeg exited
  const exitCode = await pipeline.exited;

  if (!isKaraokeModeActive() || activeSession?.youtubeId !== youtubeId) return;

  console.log(`[video-streaming] FFmpeg exited code=${exitCode} for ${youtubeId}`);

  if (exitCode !== 0) {
    console.error(`[video-streaming] Video pipeline failed (exit ${exitCode}), going idle karaoke`);
    stopVideoSession();
    return;
  }

  // Normal exit — video finished playing
  activeSession = null;

  // Wait for clients to consume the last segments before triggering song transition
  await Bun.sleep(VIDEO_ADVANCE_DELAY_MS);

  if (!isKaraokeModeActive()) return;

  if (videoFinishedCallback) {
    void videoFinishedCallback();
  } else {
    stopVideoSession();
  }
}
```

**Step 5: Update `enableKaraoke`**

Replace HLS pipeline creation with fMP4 pipeline + parser:

```typescript
export async function enableKaraoke(youtubeId?: string): Promise<void> {
  if (isKaraokeModeActive()) return;

  setKaraokeMode(true);
  setAppState("playback_mode", "karaoke");

  if (!youtubeId) {
    console.log("[video-streaming] Karaoke enabled in standby (no song playing)");
    return;
  }

  console.log(`[video-streaming] Karaoke enabled for ${youtubeId}`);
  pendingYoutubeId = youtubeId;

  try {
    const pipeline = await createVideoPipeline(youtubeId);

    if (pendingYoutubeId !== youtubeId) {
      console.log(`[video-streaming] enableKaraoke superseded for ${youtubeId}, discarding`);
      pipeline.kill();
      return;
    }

    const parser = new Fmp4Parser();
    activeSession = { sessionId: pipeline.sessionId, youtubeId, pipeline, parser };
    void streamVideoSegments(pipeline, youtubeId, parser);
  } catch (error) {
    if (pendingYoutubeId === youtubeId) {
      if (error instanceof PreferredCodecUnavailableError) {
        console.error(`[video-streaming] Karaoke rejected for ${youtubeId}: ${error.message}`);
      } else {
        console.error("[video-streaming] Failed to start video pipeline:", error);
      }
      activeSession = null;
      pendingYoutubeId = null;
    }
  }
}
```

**Step 6: Update `onSongChanged`**

Same pattern — replace HLS with fMP4:

```typescript
export async function onSongChanged(youtubeId: string): Promise<void> {
  if (!isKaraokeModeActive()) return;

  console.log(`[video-streaming] Song changed to ${youtubeId}, restarting video pipeline`);
  pendingYoutubeId = youtubeId;
  lastVideoReadyPayload = null;
  resetVideoBuffer();

  const oldSession = activeSession;
  activeSession = null;

  if (oldSession) {
    oldSession.pipeline.kill();
    oldSession.parser.reset();
  }

  try {
    const pipeline = await createVideoPipeline(youtubeId);

    if (pendingYoutubeId !== youtubeId) {
      console.log(`[video-streaming] onSongChanged superseded for ${youtubeId}, discarding`);
      pipeline.kill();
      return;
    }

    const parser = new Fmp4Parser();
    activeSession = { sessionId: pipeline.sessionId, youtubeId, pipeline, parser };
    void streamVideoSegments(pipeline, youtubeId, parser);
  } catch (error) {
    if (pendingYoutubeId === youtubeId) {
      if (error instanceof PreferredCodecUnavailableError) {
        console.error(`[video-streaming] Karaoke rejected for ${youtubeId}: ${error.message}`);
      } else {
        console.error(
          "[video-streaming] Failed to restart video pipeline after song change:",
          error,
        );
      }
      activeSession = null;
      pendingYoutubeId = null;
    }
  }
}
```

**Step 7: Update `stopVideoSession`**

```typescript
export function stopVideoSession(): void {
  pendingYoutubeId = null;
  lastVideoReadyPayload = null;

  const session = activeSession;
  activeSession = null;

  if (session) {
    session.pipeline.kill();
    session.parser.reset();
  }

  resetVideoBuffer();
}
```

**Step 8: Update `disableKaraoke`**

Same as above — remove retained session cleanup, add `resetVideoBuffer()`:

```typescript
export function disableKaraoke(): void {
  if (!isKaraokeModeActive()) return;

  setKaraokeMode(false);
  setAppState("playback_mode", "audio");
  pendingYoutubeId = null;
  lastVideoReadyPayload = null;
  console.log("[video-streaming] Karaoke disabled");

  const session = activeSession;
  activeSession = null;

  if (session) {
    session.pipeline.kill();
    session.parser.reset();
  }

  resetVideoBuffer();
  broadcastKaraokeDisabled();
}
```

**Step 9: Remove `getHlsDir` export**

Delete the `getHlsDir` function entirely. Update the export list.

**Step 10: Type-check + lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: Type errors in `video.ts` route (references `getHlsDir`) — fixed in Task 7.

**Step 11: Commit**

```bash
git add packages/server/src/lib/video-streaming.ts
git commit -m "feat(server): rewrite video streaming from HLS to fMP4 segment push via Socket.IO"
```

---

### Task 7: Server — Update Socket.IO Late-Join + Remove HLS Routes

**Files:**
- Modify: `packages/server/src/lib/io.ts` (late-joining client buffer replay)
- Modify: `packages/server/src/routes/video.ts` (gut HLS routes)

**Step 1: Update `io.ts` late-join handler**

In `io.ts`, replace the karaoke section in the `connection` handler. Late joiners now receive buffered fMP4 segments:

```typescript
// After the existing karaoke:enabled emit:
if (isKaraokeModeActive()) {
  socket.emit(SocketEvent.KARAOKE_ENABLED);

  // Send buffered video segments for late joiners
  const videoBuffer = getVideoBuffer();
  if (videoBuffer.initSegment) {
    socket.emit(SocketEvent.VIDEO_INIT, videoBuffer.initSegment);
    for (let i = 0; i < videoBuffer.segments.length; i++) {
      socket.emit(SocketEvent.VIDEO_SEGMENT, videoBuffer.segments[i], i);
    }
  }

  // Send video:ready if prebuffer is done
  const videoReady = getVideoReadyPayload();
  if (videoReady) {
    socket.emit(SocketEvent.VIDEO_READY, videoReady);
  }
}
```

Add import:
```typescript
import { getVideoBuffer } from "./video-clients.js";
```

**Step 2: Gut `video.ts` routes**

The HLS file-serving routes are no longer needed. Replace the entire file with a minimal stub that returns 410 Gone (in case any old clients try to fetch HLS):

```typescript
// packages/server/src/routes/video.ts
import { Hono } from "hono";

const app = new Hono();

// HLS routes removed — video is now streamed via Socket.IO fMP4 segments.
// Return 410 Gone for any legacy HLS requests.
app.all("/hls/*", (c) =>
  c.json({ success: false, error: "HLS removed — video uses Socket.IO MSE streaming" }, 410),
);

export const videoRoutes = app;
```

**Step 3: Type-check + lint**

Run: `pnpm -r typecheck && pnpm lint`

**Step 4: Commit**

```bash
git add packages/server/src/lib/io.ts packages/server/src/routes/video.ts
git commit -m "feat(server): replay buffered fMP4 segments to late joiners; remove HLS routes"
```

---

### Task 8: Client — Rewrite KaraokeOverlay with MSE

**Files:**
- Modify: `packages/web/src/components/KaraokeOverlay.tsx`
- Modify: `packages/web/src/lib/karaoke-mode-store.ts`

**Context:** Replace hls.js with the MediaSource Extensions API. The component listens for `video:init` and `video:segment` Socket.IO events and appends data to a `SourceBuffer`. Late joiners receive the full buffer from the server, append all segments, then seek to the elapsed position.

**Step 1: Remove hls.js dependency**

Run: `pnpm --filter @music-player/web remove hls.js`

If there's a `@types/hls.js`, remove that too.

**Step 2: Rewrite KaraokeOverlay**

Full replacement for `KaraokeOverlay.tsx`. Key changes:
- Remove: All hls.js imports, `HLS_CONFIG`, `liveSyncDurationCount`, `maybeCatchUpToLive`, `getLiveSyncTarget`, `seekToLive`, `startupCatchUpAppliedRef`, `mountedBeforeReadyRef`
- Add: MediaSource + SourceBuffer setup, Socket.IO listeners for `video:init` / `video:segment`
- Keep: Volume, fullscreen, PiP, close, preparing overlay UI unchanged

```typescript
// packages/web/src/components/KaraokeOverlay.tsx
import type { NowPlaying } from "@music-player/shared";
import { SocketEvent } from "@music-player/shared";
import { Maximize2, PictureInPicture2, Volume2, VolumeX, X } from "lucide-react";
import type React from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import { socket } from "../lib/socket.js";

// Codec string for fMP4 — avc1 baseline + AAC-LC (covers most YouTube sources)
// MSE requires an explicit codec string for addSourceBuffer().
// avc1.42E01E = Baseline profile, level 3.0 — widely supported
// avc1.640028 = High profile, level 4.0 — better quality, still universal
// mp4a.40.2 = AAC-LC — standard audio codec
// We try High first, fall back to Baseline if the SourceBuffer rejects it.
const CODEC_STRINGS = [
  'video/mp4; codecs="avc1.640028, mp4a.40.2"', // High profile
  'video/mp4; codecs="avc1.42E01E, mp4a.40.2"', // Baseline fallback
  'video/mp4; codecs="avc1.4D4028, mp4a.40.2"', // Main profile fallback
];

interface KaraokeOverlayProps {
  onClose: () => void;
  onAudioMute: () => void;
  onAudioResume: () => void;
  song: NowPlaying | null;
  videoReady: boolean;
  videoSessionId: string | null;
  videoStartedAtMs: number | null;
  videoVolume: number;
  videoMuted: boolean;
  onVideoVolumeChange: (volume: number) => void;
  onVideoMuteToggle: () => void;
  pictureInPictureRef?: React.MutableRefObject<(() => Promise<void>) | null>;
  isVisible: boolean;
}

export function KaraokeOverlay({
  onClose,
  onAudioMute,
  onAudioResume,
  song,
  videoReady,
  videoStartedAtMs,
  videoVolume,
  videoMuted,
  onVideoVolumeChange,
  onVideoMuteToggle,
  pictureInPictureRef,
  isVisible,
}: KaraokeOverlayProps): React.ReactNode {
  const videoRef = useRef<HTMLVideoElement>(null);
  const mediaSourceRef = useRef<MediaSource | null>(null);
  const sourceBufferRef = useRef<SourceBuffer | null>(null);
  const destroyedRef = useRef(false);
  const initializedRef = useRef(false);
  // Queue for segments that arrive while SourceBuffer is still updating
  const pendingSegmentsRef = useRef<ArrayBuffer[]>([]);
  const [isSyncing, setIsSyncing] = useState(false);
  // Track whether late-join seek has been done
  const lateJoinSeekedRef = useRef(false);

  // Mute audio stream on mount, restore on unmount
  useEffect(() => {
    onAudioMute();
    return () => {
      onAudioResume();
    };
  }, [onAudioMute, onAudioResume]);

  // Sync volume to video element
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = videoMuted;
    video.volume = videoMuted ? 0 : videoVolume;
  }, [videoMuted, videoVolume]);

  /** Append an ArrayBuffer to the SourceBuffer, queuing if busy. */
  const appendToSourceBuffer = useCallback((data: ArrayBuffer): void => {
    const sb = sourceBufferRef.current;
    if (!sb) {
      pendingSegmentsRef.current.push(data);
      return;
    }

    if (sb.updating) {
      pendingSegmentsRef.current.push(data);
      return;
    }

    try {
      sb.appendBuffer(data);
    } catch (error) {
      console.error("[KaraokeOverlay] appendBuffer error:", error);
    }
  }, []);

  /** Flush queued segments after SourceBuffer finishes an update. */
  const flushPendingSegments = useCallback((): void => {
    const sb = sourceBufferRef.current;
    if (!sb || sb.updating) return;

    const next = pendingSegmentsRef.current.shift();
    if (next) {
      try {
        sb.appendBuffer(next);
      } catch (error) {
        console.error("[KaraokeOverlay] appendBuffer (flush) error:", error);
      }
    }
  }, []);

  /** Initialize MediaSource and attach to video element. */
  const initializeMediaSource = useCallback((): void => {
    if (initializedRef.current || destroyedRef.current) return;

    const video = videoRef.current;
    if (!video) return;

    if (!("MediaSource" in window)) {
      console.error("[KaraokeOverlay] MediaSource API not supported");
      return;
    }

    initializedRef.current = true;
    const ms = new MediaSource();
    mediaSourceRef.current = ms;

    video.src = URL.createObjectURL(ms);

    ms.addEventListener("sourceopen", () => {
      if (destroyedRef.current) return;

      // Find a supported codec string
      let codec: string | null = null;
      for (const c of CODEC_STRINGS) {
        if (MediaSource.isTypeSupported(c)) {
          codec = c;
          break;
        }
      }

      if (!codec) {
        console.error("[KaraokeOverlay] No supported fMP4 codec found");
        return;
      }

      try {
        const sb = ms.addSourceBuffer(codec);
        sourceBufferRef.current = sb;

        sb.addEventListener("updateend", () => {
          flushPendingSegments();
        });

        // Flush any segments that arrived before sourceopen
        flushPendingSegments();
      } catch (error) {
        console.error("[KaraokeOverlay] addSourceBuffer error:", error);
      }
    });
  }, [flushPendingSegments]);

  /** Late-join: seek to the expected elapsed position. */
  const seekToElapsedPosition = useCallback((): void => {
    const video = videoRef.current;
    if (!video || !videoStartedAtMs || lateJoinSeekedRef.current) return;

    const elapsed = Math.max(0, (Date.now() - videoStartedAtMs) / 1000);
    if (elapsed < 1) return; // Just started, no seek needed

    // Only seek if we have enough buffered data
    if (video.buffered.length > 0) {
      const bufferedEnd = video.buffered.end(video.buffered.length - 1);
      const seekTarget = Math.min(elapsed, bufferedEnd - 0.5);
      if (seekTarget > 1) {
        lateJoinSeekedRef.current = true;
        video.currentTime = seekTarget;
        console.log(`[KaraokeOverlay] Late-join seek to ${seekTarget.toFixed(1)}s (elapsed: ${elapsed.toFixed(1)}s)`);
      }
    }
  }, [videoStartedAtMs]);

  // Socket.IO listeners for video segments
  useEffect(() => {
    function onVideoInit(data: ArrayBuffer): void {
      if (destroyedRef.current) return;
      appendToSourceBuffer(data);
    }

    function onVideoSegment(data: ArrayBuffer, _index: number): void {
      if (destroyedRef.current) return;
      appendToSourceBuffer(data);
    }

    socket.on(SocketEvent.VIDEO_INIT, onVideoInit);
    socket.on(SocketEvent.VIDEO_SEGMENT, onVideoSegment);

    return () => {
      socket.off(SocketEvent.VIDEO_INIT, onVideoInit);
      socket.off(SocketEvent.VIDEO_SEGMENT, onVideoSegment);
    };
  }, [appendToSourceBuffer]);

  // Initialize MediaSource when video is ready and visible
  useEffect(() => {
    if (isVisible && videoReady) {
      initializeMediaSource();
    }
  }, [initializeMediaSource, isVisible, videoReady]);

  // Auto-play when segments arrive
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !videoReady || !isVisible) return;

    const tryPlay = (): void => {
      if (video.paused && video.buffered.length > 0) {
        video.play().catch((err) => {
          console.warn("[KaraokeOverlay] Playback start blocked:", err);
        });

        // Late-join seek after play starts
        seekToElapsedPosition();
      }
    };

    // Check periodically until playback starts
    const interval = setInterval(tryPlay, 500);
    tryPlay();

    return () => clearInterval(interval);
  }, [videoReady, isVisible, seekToElapsedPosition]);

  // Cleanup on unmount / song change
  useEffect(() => {
    destroyedRef.current = false;

    return () => {
      destroyedRef.current = true;
      initializedRef.current = false;
      lateJoinSeekedRef.current = false;
      pendingSegmentsRef.current = [];

      const sb = sourceBufferRef.current;
      const ms = mediaSourceRef.current;
      const video = videoRef.current;

      sourceBufferRef.current = null;
      mediaSourceRef.current = null;

      if (ms && ms.readyState === "open") {
        try {
          if (sb) ms.removeSourceBuffer(sb);
          ms.endOfStream();
        } catch {
          // Already closed
        }
      }

      if (video) {
        video.pause();
        URL.revokeObjectURL(video.src);
        video.removeAttribute("src");
        video.load();
      }
    };
  }, []);

  // PiP support
  useEffect(() => {
    if (!pictureInPictureRef) return;

    pictureInPictureRef.current = async () => {
      const video = videoRef.current;
      if (!video) return;

      if (typeof video.requestPictureInPicture === "function") {
        await video.requestPictureInPicture();
        return;
      }

      const safariVideo = video as HTMLVideoElement & {
        webkitSupportsPresentationMode?: (mode: string) => boolean;
        webkitSetPresentationMode?: (mode: string) => void;
      };

      if (
        typeof safariVideo.webkitSupportsPresentationMode === "function" &&
        safariVideo.webkitSupportsPresentationMode("picture-in-picture") &&
        typeof safariVideo.webkitSetPresentationMode === "function"
      ) {
        safariVideo.webkitSetPresentationMode("picture-in-picture");
      }
    };

    return () => {
      pictureInPictureRef.current = null;
    };
  }, [pictureInPictureRef]);

  const handleFullscreen = useCallback((): void => {
    const video = videoRef.current;
    if (!video) return;

    const fullscreenVideo = video as HTMLVideoElement & {
      webkitEnterFullscreen?: () => void;
      webkitSupportsFullscreen?: boolean;
      webkitSetPresentationMode?: (mode: "fullscreen" | "inline" | "picture-in-picture") => void;
      webkitSupportsPresentationMode?: (mode: string) => boolean;
    };

    if (typeof video.requestFullscreen === "function") {
      void video.requestFullscreen();
      return;
    }

    if (
      typeof fullscreenVideo.webkitSetPresentationMode === "function" &&
      typeof fullscreenVideo.webkitSupportsPresentationMode === "function" &&
      fullscreenVideo.webkitSupportsPresentationMode("fullscreen")
    ) {
      fullscreenVideo.webkitSetPresentationMode("fullscreen");
      return;
    }

    if (
      fullscreenVideo.webkitSupportsFullscreen &&
      typeof fullscreenVideo.webkitEnterFullscreen === "function"
    ) {
      fullscreenVideo.webkitEnterFullscreen();
    }
  }, []);

  const handleMuteToggle = useCallback((): void => {
    onVideoMuteToggle();
  }, [onVideoMuteToggle]);

  const handlePip = useCallback((): void => {
    void pictureInPictureRef?.current?.();
  }, [pictureInPictureRef]);

  /** Manual sync: seek to expected elapsed position using server clock. */
  const handleSync = useCallback((): void => {
    const video = videoRef.current;
    if (!video || !videoStartedAtMs) return;

    const elapsed = Math.max(0, (Date.now() - videoStartedAtMs) / 1000);
    if (video.buffered.length === 0) return;

    const bufferedEnd = video.buffered.end(video.buffered.length - 1);
    const seekTarget = Math.min(elapsed, bufferedEnd - 0.5);

    const drift = Math.abs(seekTarget - video.currentTime);
    if (drift < 1) return; // Already synced

    setIsSyncing(true);
    video.currentTime = seekTarget;
    video.addEventListener(
      "seeked",
      () => {
        if (!destroyedRef.current) setIsSyncing(false);
      },
      { once: true },
    );
  }, [videoStartedAtMs]);

  return (
    <div
      className={`fixed inset-0 z-40 flex items-center justify-center bg-black/70 backdrop-blur-sm pb-(--spacing-bar-height)${isVisible ? "" : " hidden"}`}
    >
      <div className="group relative w-[80vw] max-w-5xl rounded-xl overflow-hidden shadow-2xl bg-black aspect-video">
        {/* Top-right controls */}
        <div className="absolute top-3 right-3 z-20 flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity duration-200">
          <button
            type="button"
            onClick={handlePip}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80 transition-colors"
            aria-label="Picture in picture"
          >
            <PictureInPicture2 size={14} />
          </button>
          <button
            type="button"
            onClick={handleFullscreen}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80 transition-colors"
            aria-label="Enter fullscreen"
          >
            <Maximize2 size={14} />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80 transition-colors"
            aria-label="Close video"
          >
            <X size={16} />
          </button>
        </div>

        {/* Preparing overlay */}
        {!videoReady && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-black">
            {song?.thumbnail_url && (
              <img
                src={song.thumbnail_url}
                alt=""
                aria-hidden
                className="absolute inset-0 h-full w-full object-cover opacity-20 blur-2xl scale-110 pointer-events-none"
              />
            )}
            <div className="relative flex flex-col items-center gap-3">
              <div className="h-8 w-8 animate-spin rounded-full border-2 border-purple-400 border-t-transparent" />
              <p className="text-sm font-medium text-white/80">Preparing video...</p>
              {song && (
                <p className="max-w-xs truncate text-xs text-white/40 text-center">{song.title}</p>
              )}
            </div>
          </div>
        )}

        {/* Syncing overlay */}
        {isSyncing && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-black/70">
            <div className="flex flex-col items-center gap-2">
              <div className="h-6 w-6 animate-spin rounded-full border-2 border-purple-400 border-t-transparent" />
              <p className="text-xs font-medium text-white/70">Syncing...</p>
            </div>
          </div>
        )}

        {/* Video element */}
        <video
          ref={videoRef}
          className="h-full w-full object-contain"
          playsInline
          onError={(e) => {
            if (!destroyedRef.current) {
              const code = e.currentTarget.error?.code ?? 0;
              const msg = e.currentTarget.error?.message ?? "unknown";
              console.error("[KaraokeOverlay] Video element error:", code, msg);
            }
          }}
        >
          <track kind="captions" />
        </video>

        {/* Bottom controls */}
        {videoReady && (
          <div className="absolute bottom-3 left-3 z-20 flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity duration-200">
            <button
              type="button"
              onClick={handleSync}
              disabled={!videoReady}
              className="flex h-8 items-center justify-center rounded-full bg-purple-500 px-3 text-xs font-bold tracking-[0.8px] text-white transition-colors hover:bg-purple-400 disabled:cursor-not-allowed disabled:opacity-40"
              aria-label="Sync to live position"
            >
              SYNC
            </button>
            <button
              type="button"
              onClick={handleMuteToggle}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80 transition-colors"
              aria-label={videoMuted ? "Unmute video" : "Mute video"}
            >
              {videoMuted || videoVolume === 0 ? <VolumeX size={14} /> : <Volume2 size={14} />}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={videoMuted ? 0 : videoVolume}
              onChange={(e) => {
                const v = Number.parseFloat(e.target.value);
                onVideoVolumeChange(v);
              }}
              className="w-20 accent-purple-400 cursor-pointer"
              aria-label="Video volume"
            />
          </div>
        )}
      </div>
    </div>
  );
}
```

**Step 3: Update `karaoke-mode-store.ts`**

No changes needed to the store — it already manages `videoReady` / `videoReadyPayload` via `video:ready` socket event. The new `video:init` and `video:segment` events are handled directly in `KaraokeOverlay.tsx`.

**Step 4: Update parent component props**

In `packages/web/src/routes/_app.tsx`, the `KaraokeOverlay` usage needs to pass `videoStartedAtMs` instead of `videoSessionId`:

Find where `<KaraokeOverlay>` is rendered and change:
- Remove: `videoSessionId={videoReadyPayload?.sessionId ?? null}`
- Add: `videoStartedAtMs={videoReadyPayload?.startedAt ?? null}`

Keep `videoSessionId` in the prop if it's used elsewhere, or remove it from the interface.

**Step 5: Type-check + lint**

Run: `pnpm -r typecheck && pnpm lint`

**Step 6: Commit**

```bash
git add packages/web/src/components/KaraokeOverlay.tsx packages/web/src/routes/_app.tsx
git commit -m "feat(web): replace hls.js with MSE SourceBuffer for karaoke video playback"
```

---

### Task 9: Client — Remove hls.js + Simplify karaoke-sync.ts

**Files:**
- Modify: `packages/web/package.json` (remove hls.js)
- Modify or Delete: `packages/web/src/lib/karaoke-sync.ts`
- Modify or Delete: `packages/web/src/lib/karaoke-sync.test.ts`

**Step 1: Remove hls.js dependency**

```bash
pnpm --filter @music-player/web remove hls.js
```

Check if `@types/hls.js` exists and remove if so.

**Step 2: Simplify karaoke-sync.ts**

The old sync utilities (`computeBufferedSeekTarget`, `computeLiveSyncTarget`) were designed for HLS live edge chasing. Replace with a single simple function:

```typescript
// packages/web/src/lib/karaoke-sync.ts

/**
 * Compute the expected playback position based on server clock.
 * Used for late-join seek and manual sync button.
 */
export function computeExpectedPosition(startedAtMs: number, nowMs: number = Date.now()): number {
  return Math.max(0, (nowMs - startedAtMs) / 1000);
}
```

**Step 3: Update the test file**

```typescript
// packages/web/src/lib/karaoke-sync.test.ts
import { describe, expect, test } from "vitest";
import { computeExpectedPosition } from "./karaoke-sync.js";

describe("computeExpectedPosition", () => {
  test("returns elapsed seconds since startedAt", () => {
    const position = computeExpectedPosition(90_000, 100_000);
    expect(position).toBe(10);
  });

  test("clamps to zero if startedAt is in the future", () => {
    const position = computeExpectedPosition(110_000, 100_000);
    expect(position).toBe(0);
  });
});
```

**Step 4: Run tests**

Run: `pnpm test:web -- --filter karaoke-sync`
Expected: PASS

**Step 5: Type-check + lint**

Run: `pnpm -r typecheck && pnpm lint`

**Step 6: Commit**

```bash
git add packages/web/src/lib/karaoke-sync.ts packages/web/src/lib/karaoke-sync.test.ts packages/web/package.json pnpm-lock.yaml
git commit -m "refactor(web): remove hls.js dependency, simplify karaoke-sync"
```

---

### Task 10: Server — Update Existing Tests

**Files:**
- Modify: `packages/server/src/lib/video-pipeline.test.ts`
- Modify: `packages/server/src/routes/internal/admin-karaoke.test.ts`
- Modify: `packages/server/src/routes/internal/admin-playback.test.ts` (if it references `getHlsDir`)

**Context:** Existing tests reference old `VideoPipeline` interface fields (`outputDir`, `playlistPath`) and HLS-specific mocks. Update them to match the new `stdout`-based interface.

**Step 1: Update video-pipeline.test.ts**

The `parseDirectStreamUrls`, `getYtDlpAttempts`, `getFfmpegInputArgs`, `getFfmpegCodecArgs` tests should be unchanged (these functions are unmodified). Only update tests that reference `outputDir` or `playlistPath` on the `VideoPipeline` return type.

**Step 2: Update admin-karaoke.test.ts**

The mock for `../../lib/video-streaming.js` may reference `getHlsDir` — remove that mock. Update any assertions about HLS directory creation.

**Step 3: Search for other references**

Run: `grep -r "getHlsDir\|outputDir\|playlistPath\|hls_list_size" packages/server/src/ --include="*.test.ts"`

Update each reference.

**Step 4: Run all server tests**

Run: `pnpm test:server`
Expected: No NEW failures (pre-existing failures from before are OK)

**Step 5: Commit**

```bash
git add packages/server/src/lib/video-pipeline.test.ts packages/server/src/routes/internal/admin-karaoke.test.ts
git commit -m "test(server): update video tests for fMP4 stdout pipeline"
```

---

### Task 11: Integration Test — Full Flow Verification

**Files:** No new files — manual verification

**Step 1: Type-check everything**

Run: `pnpm -r typecheck`
Expected: PASS

**Step 2: Lint everything**

Run: `pnpm lint`
Expected: PASS (or only pre-existing warnings)

**Step 3: Run all tests**

Run: `pnpm test`
Expected: No new failures

**Step 4: Check for dead imports**

Search for any remaining references to removed code:

```bash
grep -r "hls\.js\|Hls\b\|getHlsDir\|HLS_BASE_DIR\|cleanupHlsDir\|pollForFile\|RetainedVideoSession\|retainedSessions\|retainSession" packages/server/src/ packages/web/src/ --include="*.ts" --include="*.tsx"
```

Remove any dead imports or references found.

**Step 5: Final commit**

```bash
git add -A
git commit -m "chore: clean up dead HLS references after MSE rewrite"
```

---

## Codec Compatibility Notes

The MSE rewrite assumes the video codec from YouTube is MSE-compatible. Current yt-dlp format selection:
1. **avc1 (H.264)** — universally supported by MSE across all browsers
2. **vp9** — supported by MSE in Chrome/Firefox but **NOT Safari** (Safari supports vp9 in `<video>` but not in MSE SourceBuffer)

If vp9 sources cause issues on Safari, the `CODEC_STRINGS` array in `KaraokeOverlay.tsx` will need a VP9 variant:
```typescript
'video/mp4; codecs="vp9, opus"'
```

Or the yt-dlp format selection in `video-pipeline.ts` could be restricted to avc1-only for karaoke mode. The current fallback order already prefers avc1 first.

## Rollback Path

If MSE has issues in production:
1. `git revert` the commits
2. HLS code is restored
3. `pnpm --filter @music-player/web add hls.js`

The changes are isolated to the video pipeline — audio streaming, queue management, and all other features are unaffected.
