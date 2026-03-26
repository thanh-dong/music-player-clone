import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

// Use vi.hoisted so these are available when the hoisted vi.mock runs
const { onHandlers, mockSocket } = vi.hoisted(() => {
  const onHandlers = new Map<string, Set<(...args: unknown[]) => void>>();
  const mockSocket = {
    on: vi.fn((event: string, handler: (...args: unknown[]) => void) => {
      if (!onHandlers.has(event)) onHandlers.set(event, new Set());
      onHandlers.get(event)?.add(handler);
    }),
    off: vi.fn(),
  };
  return { onHandlers, mockSocket };
});

vi.mock("../lib/socket.js", () => ({
  socket: mockSocket,
}));

import { useRealtimeQueue } from "./useRealtimeQueue.js";

function createWrapper(): ({ children }: { children: ReactNode }) => ReactNode {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}

afterEach(() => {
  onHandlers.clear();
  mockSocket.on.mockClear();
  mockSocket.off.mockClear();
});

describe("useRealtimeQueue", () => {
  it("subscribes to socket events on mount", () => {
    renderHook(() => useRealtimeQueue(), { wrapper: createWrapper() });

    const subscribedEvents = [...onHandlers.keys()];
    expect(subscribedEvents).toContain("connect");
    expect(subscribedEvents).toContain("disconnect");
    expect(subscribedEvents).toContain("connect_error");
    expect(mockSocket.on).toHaveBeenCalled();
  });

  it("unsubscribes from socket events on unmount", () => {
    mockSocket.on.mockClear();
    mockSocket.off.mockClear();

    const { unmount } = renderHook(() => useRealtimeQueue(), {
      wrapper: createWrapper(),
    });

    const onCallCount = mockSocket.on.mock.calls.length;
    expect(onCallCount).toBeGreaterThan(0);

    unmount();

    // Each on() call should have a corresponding off() call
    const offEvents = mockSocket.off.mock.calls.map((c: unknown[]) => c[0]);
    const onEvents = mockSocket.on.mock.calls.map((c: unknown[]) => c[0]);
    expect(offEvents.sort()).toEqual(onEvents.sort());
  });

  it("returns isOffline=false initially", () => {
    const { result } = renderHook(() => useRealtimeQueue(), {
      wrapper: createWrapper(),
    });
    expect(result.current.isOffline).toBe(false);
  });

  it("subscribes to queue:updated event", () => {
    renderHook(() => useRealtimeQueue(), { wrapper: createWrapper() });
    expect(onHandlers.has("queue:updated")).toBe(true);
  });

  it("subscribes to nowplaying:changed event", () => {
    renderHook(() => useRealtimeQueue(), { wrapper: createWrapper() });
    expect(onHandlers.has("nowplaying:changed")).toBe(true);
  });
});
