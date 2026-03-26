import type { ListenerInfo } from "@music-player/shared";
import { SocketEvent } from "@music-player/shared";
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// ── Socket mock (same pattern as useRealtimeQueue.test.tsx) ──────────
const { mockSocket } = vi.hoisted(() => {
  const mockSocket = {
    on: vi.fn(),
    off: vi.fn(),
    emit: vi.fn(),
  };
  return { mockSocket };
});

vi.mock("../lib/socket.js", () => ({
  socket: mockSocket,
}));

import { useListeners } from "./useListeners.js";

const testUser: ListenerInfo = {
  slack_id: "U001",
  display_name: "Test User",
  avatar_url: "https://example.com/avatar.jpg",
};

type StreamState = "idle" | "buffering" | "playing" | "paused" | "error";

type HookProps = {
  streamState: StreamState;
  user: ListenerInfo | null;
  isDemo: boolean;
  nowPlaying: boolean;
};

describe("useListeners", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mockSocket.on.mockClear();
    mockSocket.off.mockClear();
    mockSocket.emit.mockClear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // ── Join/leave emission ──────────────────────────────────────────

  it("emits LISTENER_JOIN when streamState becomes playing (after debounce)", () => {
    const { rerender } = renderHook(
      ({ streamState, user, isDemo, nowPlaying }: HookProps) =>
        useListeners({ streamState, user, isDemo, nowPlaying }),
      { initialProps: { streamState: "idle", user: testUser, isDemo: false, nowPlaying: false } },
    );

    rerender({ streamState: "playing", user: testUser, isDemo: false, nowPlaying: true });

    // Not yet — debounced
    expect(mockSocket.emit).not.toHaveBeenCalledWith(SocketEvent.LISTENER_JOIN, expect.anything());

    act(() => vi.advanceTimersByTime(2000));

    expect(mockSocket.emit).toHaveBeenCalledWith(SocketEvent.LISTENER_JOIN, {
      slack_id: testUser.slack_id,
      display_name: testUser.display_name,
      avatar_url: testUser.avatar_url,
    });
  });

  it("emits LISTENER_LEAVE when streamState leaves playing (after debounce)", () => {
    const { rerender } = renderHook(
      ({ streamState, user, isDemo, nowPlaying }: HookProps) =>
        useListeners({ streamState, user, isDemo, nowPlaying }),
      { initialProps: { streamState: "playing", user: testUser, isDemo: false, nowPlaying: true } },
    );

    // Complete the join first
    act(() => vi.advanceTimersByTime(2000));
    mockSocket.emit.mockClear();

    rerender({ streamState: "idle", user: testUser, isDemo: false, nowPlaying: false });
    act(() => vi.advanceTimersByTime(2000));

    expect(mockSocket.emit).toHaveBeenCalledWith(SocketEvent.LISTENER_LEAVE);
  });

  // ── Guard: demo mode and null user ───────────────────────────────

  it("does not emit events in demo mode", () => {
    const { rerender } = renderHook(
      ({ streamState, user, isDemo, nowPlaying }: HookProps) =>
        useListeners({ streamState, user, isDemo, nowPlaying }),
      { initialProps: { streamState: "idle", user: testUser, isDemo: true, nowPlaying: false } },
    );

    rerender({ streamState: "playing", user: testUser, isDemo: true, nowPlaying: true });
    act(() => vi.advanceTimersByTime(2000));

    expect(mockSocket.emit).not.toHaveBeenCalled();
  });

  it("does not emit events when user is null", () => {
    const { rerender } = renderHook(
      ({ streamState, user, isDemo, nowPlaying }: HookProps) =>
        useListeners({ streamState, user, isDemo, nowPlaying }),
      { initialProps: { streamState: "idle", user: null, isDemo: false, nowPlaying: false } },
    );

    rerender({ streamState: "playing", user: null, isDemo: false, nowPlaying: false });
    act(() => vi.advanceTimersByTime(2000));

    expect(mockSocket.emit).not.toHaveBeenCalled();
  });

  // ── Debounce: rapid toggle cancels pending emit ──────────────────

  it("cancels join if streamState reverts before debounce completes", () => {
    const { rerender } = renderHook(
      ({ streamState, user, isDemo, nowPlaying }: HookProps) =>
        useListeners({ streamState, user, isDemo, nowPlaying }),
      { initialProps: { streamState: "idle", user: testUser, isDemo: false, nowPlaying: false } },
    );

    // Start playing then stop quickly
    rerender({ streamState: "playing", user: testUser, isDemo: false, nowPlaying: true });
    act(() => vi.advanceTimersByTime(200)); // not yet fired
    rerender({ streamState: "idle", user: testUser, isDemo: false, nowPlaying: false });
    act(() => vi.advanceTimersByTime(2000)); // drain all timers

    // Join should never have been emitted
    expect(mockSocket.emit).not.toHaveBeenCalledWith(SocketEvent.LISTENER_JOIN, expect.anything());
  });

  // ── Cleanup on unmount ───────────────────────────────────────────

  it("sends immediate LISTENER_LEAVE on unmount if actively joined", () => {
    const { unmount } = renderHook(
      ({ streamState, user, isDemo, nowPlaying }: HookProps) =>
        useListeners({ streamState, user, isDemo, nowPlaying }),
      { initialProps: { streamState: "playing", user: testUser, isDemo: false, nowPlaying: true } },
    );

    // Complete the join
    act(() => vi.advanceTimersByTime(2000));
    mockSocket.emit.mockClear();

    unmount();

    expect(mockSocket.emit).toHaveBeenCalledWith(SocketEvent.LISTENER_LEAVE);
  });

  it("does not send LISTENER_LEAVE on unmount if never joined", () => {
    const { unmount } = renderHook(() =>
      useListeners({ streamState: "idle", user: testUser, isDemo: false, nowPlaying: false }),
    );

    unmount();

    expect(mockSocket.emit).not.toHaveBeenCalledWith(SocketEvent.LISTENER_LEAVE);
  });

  it("re-emits LISTENER_JOIN when user identity changes while already joined", () => {
    const { rerender } = renderHook(
      ({ streamState, user, isDemo, nowPlaying }: HookProps) =>
        useListeners({ streamState, user, isDemo, nowPlaying }),
      { initialProps: { streamState: "playing", user: testUser, isDemo: false, nowPlaying: true } },
    );

    act(() => vi.advanceTimersByTime(2000));
    mockSocket.emit.mockClear();

    rerender({
      streamState: "playing",
      user: { ...testUser, display_name: "New Alias" },
      isDemo: false,
      nowPlaying: true,
    });

    expect(mockSocket.emit).toHaveBeenCalledWith(SocketEvent.LISTENER_JOIN, {
      slack_id: testUser.slack_id,
      display_name: "New Alias",
      avatar_url: testUser.avatar_url,
    });
  });
});
