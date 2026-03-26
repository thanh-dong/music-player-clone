import { describe, expect, it, mock } from "bun:test";

// Mock all heavy dependencies before importing the module
mock.module("./audio-advance.js", () => ({
  handleAudioFinished: mock(async () => {}),
}));
mock.module("./audio-streaming.js", () => ({
  streamAudioChunks: mock(async () => {}),
}));
mock.module("./audio-clients.js", () => ({
  closeAllAudioClients: mock(() => {}),
  resetStreamState: mock(() => {}),
  getStreamStartedAt: mock(() => null),
  pushAudioChunk: mock(() => ({ prebufferReady: false })),
}));
mock.module("./audio-extraction.js", () => ({
  extractWithRetry: mock(async () => ({ url: "https://example.com/audio-source" })),
  isTransientError: mock(() => true),
}));
mock.module("./audio-prefetch.js", () => ({
  handleQueueOrderChanged: mock(() => {}),
  refreshAutoAdvancePrefetchFromDb: mock(async () => {}),
  getNextCandidateYoutubeId: mock(() => null),
}));
mock.module("./broadcast.js", () => ({
  broadcastAudioError: mock(() => {}),
  broadcastAudioFinished: mock(() => {}),
  broadcastAudioReady: mock(() => {}),
  broadcastCookiesExpired: mock(() => {}),
}));
mock.module("./ffmpeg-pipeline.js", () => ({
  createFfmpegPipeline: mock(() => ({
    stdout: new ReadableStream(),
    format: "mp3",
    mimeType: "audio/mpeg",
    process: { pid: 1, exitCode: 0 },
    exited: Promise.resolve(0),
    kill: mock(() => {}),
  })),
}));
mock.module("./karaoke-state.js", () => ({
  isKaraokeModeActive: mock(() => false),
}));

const {
  getCurrentStreamInfo,
  getPausedStreamInfo,
  isAudioPlaying,
  isAudioProcessing,
  playAudio,
  stopAudio,
} = await import("./stream-session.js");

describe("stream-session — state query functions", () => {
  it("isAudioPlaying returns false when no session is active", () => {
    stopAudio();
    expect(isAudioPlaying()).toBe(false);
  });

  it("isAudioProcessing returns false when idle", () => {
    stopAudio();
    expect(isAudioProcessing()).toBe(false);
  });

  it("getCurrentStreamInfo returns null when no session is active", () => {
    stopAudio();
    expect(getCurrentStreamInfo()).toBeNull();
  });

  it("getPausedStreamInfo returns null when nothing is paused", () => {
    stopAudio();
    expect(getPausedStreamInfo()).toBeNull();
  });

  it("stopAudio is safe to call multiple times", () => {
    stopAudio();
    stopAudio();
    expect(isAudioPlaying()).toBe(false);
  });

  it("exposes stream metadata after playback starts", async () => {
    stopAudio();

    await playAudio("yt-native", "Native Stream", null, 180);

    expect(getCurrentStreamInfo()).toEqual(
      expect.objectContaining({
        youtubeId: "yt-native",
        title: "Native Stream",
        startedAt: null,
        streamId: expect.any(String),
        format: "mp3",
        mimeType: "audio/mpeg",
      }),
    );
  });
});
