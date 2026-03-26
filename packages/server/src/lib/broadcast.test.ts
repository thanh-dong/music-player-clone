import { beforeEach, describe, expect, it, mock } from "bun:test";

// Mock the io module before importing broadcast
const emitMock = mock(() => {});
mock.module("../lib/io.js", () => ({ io: { emit: emitMock } }));

// Import after mocking
const { broadcastNowPlayingChanged } = await import("./broadcast.js");

describe("broadcastNowPlayingChanged", () => {
  beforeEach(() => {
    emitMock.mockClear();
  });

  it("emits NOWPLAYING_CHANGED with the song when called with a song", () => {
    const song = {
      id: 1,
      youtube_id: "abc",
      title: "Test Song",
      thumbnail_url: null,
      added_by: "U123",
      date: "2026-02-27",
      status: "active",
      created_at: "2026-02-27T10:00:00.000Z",
      vote_count: 3,
      played: 0,
      rank: 1,
    } as const;

    broadcastNowPlayingChanged(song);

    expect(emitMock).toHaveBeenCalledTimes(1);
    expect(emitMock).toHaveBeenCalledWith("nowplaying:changed", song);
  });

  it("emits NOWPLAYING_CHANGED with null when queue is empty", () => {
    broadcastNowPlayingChanged(null);

    expect(emitMock).toHaveBeenCalledTimes(1);
    expect(emitMock).toHaveBeenCalledWith("nowplaying:changed", null);
  });
});
