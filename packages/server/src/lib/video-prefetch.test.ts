import { afterEach, describe, expect, it, mock } from "bun:test";
import type { RankedSong } from "@music-player/shared";
import type { VideoPipeline } from "./video-pipeline.js";

let mockKaraokeActive = true;
let mockNowPlayingId: string | null = null;
let mockCreatePipelineShouldFail = false;

/** Build a minimal fMP4 box with the given 4-char type and payload size. */
function makeBox(type: string, payloadSize: number): Uint8Array {
  const totalSize = 8 + payloadSize;
  const box = new Uint8Array(totalSize);
  const view = new DataView(box.buffer);
  view.setUint32(0, totalSize);
  box[4] = type.charCodeAt(0);
  box[5] = type.charCodeAt(1);
  box[6] = type.charCodeAt(2);
  box[7] = type.charCodeAt(3);
  return box;
}

/** Create a fake fMP4 init segment (ftyp + moov). */
function makeFakeInitData(): Uint8Array {
  const ftyp = makeBox("ftyp", 8);
  const moov = makeBox("moov", 16);
  const combined = new Uint8Array(ftyp.length + moov.length);
  combined.set(ftyp, 0);
  combined.set(moov, ftyp.length);
  return combined;
}

/** Create a fake fMP4 media segment (moof + mdat). */
function makeFakeMediaSegment(): Uint8Array {
  const moof = makeBox("moof", 16);
  const mdat = makeBox("mdat", 32);
  const combined = new Uint8Array(moof.length + mdat.length);
  combined.set(moof, 0);
  combined.set(mdat, moof.length);
  return combined;
}

interface FakePipeline extends VideoPipeline {
  pushChunk: (data: Uint8Array) => void;
  close: () => void;
}

function createFakePipeline(): FakePipeline {
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const stdout = new ReadableStream<Uint8Array>({
    start(ctrl) {
      controller = ctrl;
    },
  });
  return {
    sessionId: "test-session",
    stdout,
    codecFamily: "avc1" as const,
    kill: mock(() => {
      try {
        controller.close();
      } catch {
        /* already closed */
      }
    }),
    exited: new Promise(() => {}), // never resolves
    pushChunk: (data: Uint8Array) => controller.enqueue(data),
    close: () => controller.close(),
  };
}

let fakePipeline: FakePipeline | null = null;

/** Retrieve fakePipeline with a runtime guard instead of non-null assertion. */
function getPipeline(): FakePipeline {
  if (!fakePipeline) throw new Error("fakePipeline is null — pipeline was not created");
  return fakePipeline;
}

mock.module("./karaoke-state.js", () => ({
  isKaraokeModeActive: () => mockKaraokeActive,
}));

mock.module("./slack-notify.js", () => ({
  getAppState: (key: string) => {
    if (key === "now_playing_id") return mockNowPlayingId;
    return null;
  },
}));

mock.module("./fmp4-codec-detect.js", () => ({
  extractCodecsFromInitSegment: () => 'video/mp4; codecs="avc1.640028, mp4a.40.2"',
}));

mock.module("./video-pipeline.js", () => ({
  extractDirectStreamUrls: mock(async () => ({
    streams: {
      videoUrl: "https://cdn.example.com/v",
      audioUrl: "https://cdn.example.com/a",
      separateInputs: true,
    },
    codecFamily: "avc1" as const,
  })),
  createVideoPipeline: mock(async () => {
    if (mockCreatePipelineShouldFail) throw new Error("pipeline creation failed");
    fakePipeline = createFakePipeline();
    return fakePipeline;
  }),
}));

const {
  startVideoPrefetch,
  handleVideoQueueOrderChanged,
  consumeVideoPrefetch,
  resetVideoPrefetch,
} = await import("./video-prefetch.js");

function makeSong(id: number, youtubeId: string): RankedSong {
  return {
    id,
    youtube_id: youtubeId,
    title: `Song ${id}`,
    thumbnail_url: null,
    added_by: "user1",
    date: "2026-03-20",
    status: "active",
    created_at: "2026-03-20T00:00:00Z",
    vote_count: 0,
    played: 0,
    rank: id,
  };
}

/** Push fake init + media segments to the pipeline, then wait for parser processing. */
async function pushFakeSegments(pipeline: FakePipeline, mediaCount: number): Promise<void> {
  pipeline.pushChunk(makeFakeInitData());
  for (let i = 0; i < mediaCount; i++) {
    pipeline.pushChunk(makeFakeMediaSegment());
  }
  // Give the async for-await loop time to process
  await Bun.sleep(50);
}

afterEach(() => {
  resetVideoPrefetch();
  mockKaraokeActive = true;
  mockNowPlayingId = null;
  mockCreatePipelineShouldFail = false;
  fakePipeline = null;
});

describe("video-prefetch (full pipeline)", () => {
  it("startVideoPrefetch creates a pipeline for the next song", async () => {
    const songs = [makeSong(1, "playing123"), makeSong(2, "next456")];
    mockNowPlayingId = "1";

    startVideoPrefetch("playing123", songs);

    // Wait for pipeline creation
    await Bun.sleep(50);

    expect(fakePipeline).not.toBeNull();
  });

  it("consumeVideoPrefetch returns buffered segments and pipeline", async () => {
    const songs = [makeSong(1, "playing123"), makeSong(2, "next456")];
    mockNowPlayingId = "1";

    startVideoPrefetch("playing123", songs);
    await Bun.sleep(50);

    // Push init + 3 media segments (meets VIDEO_PREBUFFER_SEGMENT_COUNT = 3)
    await pushFakeSegments(getPipeline(), 3);

    const result = consumeVideoPrefetch("next456");
    expect(result).not.toBeNull();
    expect(result?.type).toBe("full");
    if (result?.type === "full") {
      expect(result.initSegment).toBeInstanceOf(Uint8Array);
      expect(result.segments.length).toBe(3);
      expect(result.detectedCodecs).toBe('video/mp4; codecs="avc1.640028, mp4a.40.2"');
      expect(result.pipeline.sessionId).toBe("test-session");
      expect(typeof result.setLiveHandler).toBe("function");
    }
  });

  it("consumeVideoPrefetch returns null for wrong youtubeId", async () => {
    const songs = [makeSong(1, "playing123"), makeSong(2, "next456")];
    mockNowPlayingId = "1";

    startVideoPrefetch("playing123", songs);
    await Bun.sleep(50);
    await pushFakeSegments(getPipeline(), 3);

    const result = consumeVideoPrefetch("wrongId");
    expect(result).toBeNull();
  });

  it("consumeVideoPrefetch clears state after consumption", async () => {
    const songs = [makeSong(1, "playing123"), makeSong(2, "next456")];
    mockNowPlayingId = "1";

    startVideoPrefetch("playing123", songs);
    await Bun.sleep(50);
    await pushFakeSegments(getPipeline(), 3);

    const first = consumeVideoPrefetch("next456");
    expect(first).not.toBeNull();

    const second = consumeVideoPrefetch("next456");
    expect(second).toBeNull();
  });

  it("consumeVideoPrefetch returns null if init segment not yet received", async () => {
    const songs = [makeSong(1, "playing123"), makeSong(2, "next456")];
    mockNowPlayingId = "1";

    startVideoPrefetch("playing123", songs);
    await Bun.sleep(50);

    // Don't push any segments — init not available yet
    const result = consumeVideoPrefetch("next456");
    expect(result).toBeNull();
  });

  it("setLiveHandler receives new segments after consumption", async () => {
    const songs = [makeSong(1, "playing123"), makeSong(2, "next456")];
    mockNowPlayingId = "1";

    startVideoPrefetch("playing123", songs);
    await Bun.sleep(50);
    await pushFakeSegments(getPipeline(), 3);

    const result = consumeVideoPrefetch("next456");
    expect(result).not.toBeNull();
    expect(result?.type).toBe("full");

    const liveSegments: Array<{ type: "init" | "media"; data: Uint8Array }> = [];
    if (result?.type === "full") {
      result.setLiveHandler((type: "init" | "media", data: Uint8Array) => {
        liveSegments.push({ type, data });
      });
    }

    // Push more media segments after consumption
    getPipeline().pushChunk(makeFakeMediaSegment());
    await Bun.sleep(50);

    expect(liveSegments.length).toBe(1);
    expect(liveSegments[0].type).toBe("media");
  });

  it("handleVideoQueueOrderChanged kills old prefetch when candidate changes", async () => {
    const songs1 = [makeSong(1, "playing123"), makeSong(2, "next456")];
    mockNowPlayingId = "1";

    startVideoPrefetch("playing123", songs1);
    await Bun.sleep(50);
    const firstPipeline = getPipeline();
    await pushFakeSegments(firstPipeline, 3);

    // Queue changes — new next song
    const songs2 = [makeSong(1, "playing123"), makeSong(3, "newNext789")];
    handleVideoQueueOrderChanged(songs2);
    await Bun.sleep(50);

    // Old pipeline should have been killed
    expect(firstPipeline.kill).toHaveBeenCalled();

    // Old candidate should not be consumable
    const oldResult = consumeVideoPrefetch("next456");
    expect(oldResult).toBeNull();
  });

  it("handleVideoQueueOrderChanged is no-op when candidate is unchanged", async () => {
    const songs = [makeSong(1, "playing123"), makeSong(2, "next456")];
    mockNowPlayingId = "1";

    startVideoPrefetch("playing123", songs);
    await Bun.sleep(50);
    await pushFakeSegments(getPipeline(), 3);

    // Same queue — candidate unchanged
    handleVideoQueueOrderChanged(songs);
    await Bun.sleep(50);

    // Should still have the prefetch
    const result = consumeVideoPrefetch("next456");
    expect(result).not.toBeNull();
  });

  it("resetVideoPrefetch kills the pipeline and clears all state", async () => {
    const songs = [makeSong(1, "playing123"), makeSong(2, "next456")];
    mockNowPlayingId = "1";

    startVideoPrefetch("playing123", songs);
    await Bun.sleep(50);
    const pipeline = getPipeline();
    await pushFakeSegments(pipeline, 3);

    resetVideoPrefetch();

    expect(pipeline.kill).toHaveBeenCalled();

    const result = consumeVideoPrefetch("next456");
    expect(result).toBeNull();
  });

  it("does nothing when karaoke mode is inactive", async () => {
    mockKaraokeActive = false;
    const songs = [makeSong(1, "playing123"), makeSong(2, "next456")];
    mockNowPlayingId = "1";

    startVideoPrefetch("playing123", songs);
    await Bun.sleep(50);

    expect(fakePipeline).toBeNull();
  });

  it("handles pipeline creation failure gracefully", async () => {
    mockCreatePipelineShouldFail = true;
    const songs = [makeSong(1, "playing123"), makeSong(2, "next456")];
    mockNowPlayingId = "1";

    startVideoPrefetch("playing123", songs);
    await Bun.sleep(50);

    const result = consumeVideoPrefetch("next456");
    expect(result).toBeNull();
  });

  it("returns null when no next candidate exists", () => {
    const songs = [makeSong(1, "playing123")];
    mockNowPlayingId = "1";

    startVideoPrefetch("playing123", songs);

    // No second song to prefetch
    const result = consumeVideoPrefetch("playing123");
    expect(result).toBeNull();
  });

  it("handleVideoQueueOrderChanged kills prefetch when candidate cleared", async () => {
    const songs = [makeSong(1, "playing123"), makeSong(2, "next456")];
    mockNowPlayingId = "1";

    startVideoPrefetch("playing123", songs);
    await Bun.sleep(50);
    const pipeline = getPipeline();

    // Queue now only has the playing song
    const songsNoNext = [makeSong(1, "playing123")];
    handleVideoQueueOrderChanged(songsNoNext);

    expect(pipeline.kill).toHaveBeenCalled();
  });
});
