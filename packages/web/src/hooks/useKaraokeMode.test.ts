import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { resetKaraokeModeStoreForTests } from "../lib/karaoke-mode-store.js";
import { useKaraokeMode } from "./useKaraokeMode.js";

// Mock socket
vi.mock("../lib/socket.js", () => ({
  socket: {
    on: vi.fn(),
    off: vi.fn(),
  },
}));

import { socket } from "../lib/socket.js";

describe("useKaraokeMode", () => {
  beforeEach(() => {
    resetKaraokeModeStoreForTests();
    vi.clearAllMocks();
  });

  test("returns karaokeMode=false and videoReady=false by default", () => {
    const { result } = renderHook(() => useKaraokeMode());
    expect(result.current.karaokeMode).toBe(false);
    expect(result.current.videoReady).toBe(false);
  });

  test("seeds karaokeMode=true from initialKaraokeActive before socket event", async () => {
    const { result } = renderHook(() => useKaraokeMode(true));
    // useEffect runs after render so we need to wait
    await act(async () => {});
    expect(result.current.karaokeMode).toBe(true);
  });

  test("seeds videoReady=true from initial HTTP karaoke state on refresh", async () => {
    const { result } = renderHook(() => useKaraokeMode(true, true));
    await act(async () => {});

    expect(result.current.karaokeMode).toBe(true);
    expect(result.current.videoReady).toBe(true);
  });

  test("sets karaokeMode=true on karaoke:enabled event", () => {
    const { result } = renderHook(() => useKaraokeMode());

    const calls = vi.mocked(socket.on).mock.calls;
    const enabledHandler = calls.find(([event]) => event === "karaoke:enabled")?.[1] as
      | (() => void)
      | undefined;
    expect(enabledHandler).toBeDefined();

    act(() => {
      enabledHandler?.();
    });
    expect(result.current.karaokeMode).toBe(true);
  });

  test("resets karaokeMode and videoReady on karaoke:disabled event", () => {
    const { result } = renderHook(() => useKaraokeMode());

    const calls = vi.mocked(socket.on).mock.calls;
    const enabledHandler = calls.find(([event]) => event === "karaoke:enabled")?.[1] as
      | (() => void)
      | undefined;
    const disabledHandler = calls.find(([event]) => event === "karaoke:disabled")?.[1] as
      | (() => void)
      | undefined;

    act(() => {
      enabledHandler?.();
    });
    expect(result.current.karaokeMode).toBe(true);

    act(() => {
      disabledHandler?.();
    });
    expect(result.current.karaokeMode).toBe(false);
    expect(result.current.videoReady).toBe(false);
  });

  test("sets videoReady=true on video:ready event", () => {
    const { result } = renderHook(() => useKaraokeMode());

    const calls = vi.mocked(socket.on).mock.calls;
    const videoReadyHandler = calls.find(([event]) => event === "video:ready")?.[1] as
      | ((p: { startedAt: number; seekOffset: number }) => void)
      | undefined;

    act(() => {
      videoReadyHandler?.({ startedAt: Date.now(), seekOffset: 0 });
    });
    expect(result.current.videoReady).toBe(true);
  });

  test("shares active karaoke readiness with hooks mounted later", async () => {
    const first = renderHook(() => useKaraokeMode());

    const calls = vi.mocked(socket.on).mock.calls;
    const enabledHandler = calls.find(([event]) => event === "karaoke:enabled")?.[1] as
      | (() => void)
      | undefined;
    const videoReadyHandler = calls.find(([event]) => event === "video:ready")?.[1] as
      | ((p: { startedAt: number; seekOffset: number }) => void)
      | undefined;

    act(() => {
      enabledHandler?.();
      videoReadyHandler?.({ startedAt: Date.now(), seekOffset: 0 });
    });

    expect(first.result.current.karaokeMode).toBe(true);
    expect(first.result.current.videoReady).toBe(true);

    const second = renderHook(() => useKaraokeMode(true));
    await act(async () => {});

    expect(second.result.current.karaokeMode).toBe(true);
    expect(second.result.current.videoReady).toBe(true);
  });

  test("resets videoReady on nowplaying:changed when karaoke is active", async () => {
    const { result } = renderHook(() => useKaraokeMode());
    const calls = vi.mocked(socket.on).mock.calls;

    const enabledHandler = calls.find(([event]) => event === "karaoke:enabled")?.[1] as
      | (() => void)
      | undefined;
    const videoReadyHandler = calls.find(([event]) => event === "video:ready")?.[1] as
      | ((p: { startedAt: number; seekOffset: number }) => void)
      | undefined;
    const nowPlayingChangedHandler = calls.find(([event]) => event === "nowplaying:changed")?.[1] as
      | (() => void)
      | undefined;

    act(() => {
      enabledHandler?.();
      videoReadyHandler?.({ startedAt: Date.now(), seekOffset: 0 });
    });
    expect(result.current.videoReady).toBe(true);

    act(() => {
      nowPlayingChangedHandler?.();
    });
    expect(result.current.videoReady).toBe(false);
  });

  test("does not reset videoReady on nowplaying:changed when karaoke is inactive", async () => {
    const { result } = renderHook(() => useKaraokeMode());
    const calls = vi.mocked(socket.on).mock.calls;

    const videoReadyHandler = calls.find(([event]) => event === "video:ready")?.[1] as
      | ((p: { startedAt: number; seekOffset: number }) => void)
      | undefined;
    const nowPlayingChangedHandler = calls.find(([event]) => event === "nowplaying:changed")?.[1] as
      | (() => void)
      | undefined;

    act(() => {
      videoReadyHandler?.({ startedAt: Date.now(), seekOffset: 0 });
    });
    expect(result.current.videoReady).toBe(true);

    act(() => {
      nowPlayingChangedHandler?.();
    });
    // karaoke not active — videoReady stays unchanged
    expect(result.current.videoReady).toBe(true);
  });

  test("registers socket listeners only once across multiple consumers", () => {
    renderHook(() => useKaraokeMode());
    renderHook(() => useKaraokeMode(true));

    expect(vi.mocked(socket.on)).toHaveBeenCalledTimes(4);
  });
});
