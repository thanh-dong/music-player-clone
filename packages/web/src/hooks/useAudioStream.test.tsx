import type { NowPlaying } from "@music-player/shared";
import { SocketEvent } from "@music-player/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { mockSocket, socketHandlers } = vi.hoisted(() => {
  const socketHandlers = new Map<string, Set<(...args: unknown[]) => void>>();
  const mockSocket = {
    on: vi.fn((event: string, handler: (...args: unknown[]) => void) => {
      if (!socketHandlers.has(event)) {
        socketHandlers.set(event, new Set());
      }
      socketHandlers.get(event)?.add(handler);
    }),
    off: vi.fn((event: string, handler: (...args: unknown[]) => void) => {
      socketHandlers.get(event)?.delete(handler);
    }),
  };
  return { mockSocket, socketHandlers };
});

vi.mock("../lib/socket.js", () => ({
  socket: mockSocket,
}));

import { useAudioStream } from "./useAudioStream.js";

class MockAudio {
  public src = "";
  public volume = 1;
  public muted = false;
  public preload = "";
  public crossOrigin: string | null = null;
  public playsInline = false;
  public currentTime = 0;
  public buffered = { length: 0, start: () => 0, end: () => 0 };

  private readonly listeners = new Map<string, Set<() => void>>();

  play = vi.fn(async () => {});
  pause = vi.fn(() => {});
  load = vi.fn(() => {});
  removeAttribute = vi.fn(() => {});
  addEventListener = vi.fn((event: string, handler: () => void) => {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, new Set());
    }
    this.listeners.get(event)?.add(handler);
  });
  removeEventListener = vi.fn((event: string, handler: () => void) => {
    this.listeners.get(event)?.delete(handler);
  });
  canPlayType = vi.fn((type: string) => (type.includes("mpeg") ? "probably" : ""));

  dispatch(event: string): void {
    for (const handler of this.listeners.get(event) ?? []) {
      handler();
    }
  }
}

function createWrapper(): ({ children }: { children: ReactNode }) => ReactNode {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}

describe("useAudioStream", () => {
  const audioInstances: MockAudio[] = [];
  const OriginalAudio = globalThis.Audio;

  beforeEach(() => {
    mockSocket.on.mockClear();
    mockSocket.off.mockClear();
    socketHandlers.clear();
    audioInstances.length = 0;

    vi.stubGlobal(
      "Audio",
      class extends MockAudio {
        constructor() {
          super();
          audioInstances.push(this);
        }
      },
    );
  });

  afterEach(() => {
    vi.useRealTimers();
    if (OriginalAudio) {
      vi.stubGlobal("Audio", OriginalAudio);
    } else {
      vi.unstubAllGlobals();
    }
  });

  it("uses a native audio element source for ready streams", async () => {
    const song: NowPlaying = {
      id: 1,
      youtube_id: "yt-123",
      title: "Test Song",
      thumbnail_url: null,
      added_by_name: "Tester",
      vote_count: 1,
      duration_seconds: 180,
      started_at_ms: Date.now(),
      stream_state: "ready",
      audio_stream_id: "stream-123",
      audio_format: "mp3",
      audio_mime_type: "audio/mpeg",
    };

    const { result } = renderHook(() => useAudioStream(song), { wrapper: createWrapper() });

    await act(async () => {
      result.current.startListening();
    });

    expect(audioInstances).toHaveLength(1);
    expect(audioInstances[0]?.src).toContain("/audio/stream?streamId=stream-123");
    expect(audioInstances[0]?.src).toContain("format=mp3");
    expect(audioInstances[0]?.play).toHaveBeenCalled();
  });

  it("tracks progress from the real audio element time with song offset", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-03-24T12:00:40.000Z"));

    const song: NowPlaying = {
      id: 1,
      youtube_id: "yt-123",
      title: "Test Song",
      thumbnail_url: null,
      added_by_name: "Tester",
      vote_count: 1,
      duration_seconds: 180,
      started_at_ms: new Date("2026-03-24T12:00:00.000Z").getTime(),
      stream_state: "ready",
      audio_stream_id: "stream-123",
      audio_format: "mp3",
      audio_mime_type: "audio/mpeg",
    };

    const { result } = renderHook(() => useAudioStream(song), { wrapper: createWrapper() });

    await act(async () => {
      result.current.startListening();
    });

    const audio = audioInstances[0] as MockAudio;

    act(() => {
      audio.dispatch("playing");
      vi.advanceTimersByTime(1500);
      audio.currentTime = 1.5;
      audio.dispatch("timeupdate");
    });

    expect(result.current.currentTime).toBeGreaterThan(41.3);
    expect(result.current.currentTime).toBeLessThan(41.7);
  });

  it("switches to the new stream immediately on seek events", async () => {
    const song: NowPlaying = {
      id: 1,
      youtube_id: "yt-123",
      title: "Test Song",
      thumbnail_url: null,
      added_by_name: "Tester",
      vote_count: 1,
      duration_seconds: 180,
      started_at_ms: Date.now(),
      stream_state: "ready",
      audio_stream_id: "stream-123",
      audio_format: "mp3",
      audio_mime_type: "audio/mpeg",
    };

    const { result } = renderHook(() => useAudioStream(song), { wrapper: createWrapper() });

    await act(async () => {
      result.current.startListening();
    });

    const seekHandlers = socketHandlers.get(SocketEvent.AUDIO_SEEKED);
    expect(seekHandlers?.size).toBeGreaterThan(0);

    await act(async () => {
      for (const handler of seekHandlers ?? []) {
        handler({
          youtubeId: "yt-123",
          seekSeconds: 72,
          startedAtMs: Date.now() - 72_000,
          version: 1,
          streamId: "stream-456",
          format: "mp3",
          mimeType: "audio/mpeg",
        });
      }
    });

    expect(audioInstances[0]?.src).toContain("streamId=stream-456");
    expect(audioInstances[0]?.play.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(result.current.currentTime).toBeGreaterThanOrEqual(72);
    expect(result.current.currentTime).toBeLessThan(72.1);
  });

  it("does not flash buffering on brief waiting jitter", async () => {
    vi.useFakeTimers();
    const song: NowPlaying = {
      id: 1,
      youtube_id: "yt-123",
      title: "Test Song",
      thumbnail_url: null,
      added_by_name: "Tester",
      vote_count: 1,
      duration_seconds: 180,
      started_at_ms: Date.now(),
      stream_state: "ready",
      audio_stream_id: "stream-123",
      audio_format: "mp3",
      audio_mime_type: "audio/mpeg",
    };

    const { result } = renderHook(() => useAudioStream(song), { wrapper: createWrapper() });

    await act(async () => {
      result.current.startListening();
    });

    const audio = audioInstances[0] as MockAudio;

    // First "playing" triggers startup compensation seek (pipeline latency).
    // Complete the seek cycle so state reaches "playing".
    act(() => {
      audio.dispatch("playing");
    });
    act(() => {
      audio.dispatch("seeked");
    });

    expect(result.current.streamState).toBe("playing");

    act(() => {
      audio.dispatch("waiting");
      vi.advanceTimersByTime(150);
    });

    expect(result.current.streamState).toBe("playing");

    act(() => {
      audio.dispatch("playing");
    });

    expect(result.current.streamState).toBe("playing");
  });
});
