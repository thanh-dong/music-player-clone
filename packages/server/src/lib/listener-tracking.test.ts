import { afterEach, describe, expect, it, mock } from "bun:test";
import type { ListenerInfo } from "@music-player/shared";
import { LISTENER_BROADCAST_DEBOUNCE_MS } from "@music-player/shared";

// Mock io.ts to prevent Socket.IO server creation
const mockEmit = mock(() => {});
mock.module("./io.js", () => ({
  io: { emit: mockEmit, except: () => ({ emit: mockEmit }) },
}));

const {
  addListener,
  getUniqueListeners,
  removeListener,
  removeListenerBySocketId,
  updateListenerIdentity,
} = await import("./listener-tracking.js");

function makeListener(slackId: string, name = "Test"): ListenerInfo {
  return { slack_id: slackId, display_name: name, avatar_url: null, avatar_style: null };
}

describe("listener-tracking", () => {
  // Track sockets for cleanup so module state doesn't leak between tests
  const tracked: string[] = [];

  function add(socketId: string, info: ListenerInfo): void {
    tracked.push(socketId);
    addListener(socketId, info);
  }

  afterEach(() => {
    for (const id of tracked) removeListener(id);
    tracked.length = 0;
    mockEmit.mockClear();
  });

  it("returns added listener in getUniqueListeners", () => {
    const slackId = crypto.randomUUID();
    add(`s-${slackId}`, makeListener(slackId));

    const result = getUniqueListeners();
    expect(result.some((l) => l.slack_id === slackId)).toBe(true);
  });

  it("deduplicates same slack_id from multiple sockets", () => {
    const slackId = crypto.randomUUID();
    add(`sa-${slackId}`, makeListener(slackId, "Tab 1"));
    add(`sb-${slackId}`, makeListener(slackId, "Tab 2"));

    const matches = getUniqueListeners().filter((l) => l.slack_id === slackId);
    expect(matches).toHaveLength(1);
  });

  it("does not throw when removing unknown socket", () => {
    expect(() => removeListener("nonexistent")).not.toThrow();
  });

  it("keeps user when only one of their sockets disconnects", () => {
    const slackId = crypto.randomUUID();
    const socketA = `sa-${slackId}`;
    const socketB = `sb-${slackId}`;
    add(socketA, makeListener(slackId));
    add(socketB, makeListener(slackId));

    removeListener(socketA);
    tracked.splice(tracked.indexOf(socketA), 1);

    expect(getUniqueListeners().some((l) => l.slack_id === slackId)).toBe(true);
  });

  it("removes user when all their sockets disconnect", () => {
    const slackId = crypto.randomUUID();
    const socketA = `sa-${slackId}`;
    const socketB = `sb-${slackId}`;
    addListener(socketA, makeListener(slackId));
    addListener(socketB, makeListener(slackId));

    removeListener(socketA);
    removeListener(socketB);

    expect(getUniqueListeners().some((l) => l.slack_id === slackId)).toBe(false);
  });

  it("removeListenerBySocketId removes the listener", () => {
    const slackId = crypto.randomUUID();
    const socketId = `s-${slackId}`;
    addListener(socketId, makeListener(slackId));

    removeListenerBySocketId(socketId);

    expect(getUniqueListeners().some((l) => l.slack_id === slackId)).toBe(false);
  });

  it("broadcasts updated list after debounce", async () => {
    const slackId = crypto.randomUUID();
    add(`s-${slackId}`, makeListener(slackId));

    // Should not have broadcast immediately
    expect(mockEmit).not.toHaveBeenCalled();

    // Wait for debounce + buffer
    await Bun.sleep(LISTENER_BROADCAST_DEBOUNCE_MS + 100);

    expect(mockEmit).toHaveBeenCalled();
    const lastCall = mockEmit.mock.calls[mockEmit.mock.calls.length - 1] as unknown[];
    expect(lastCall[0]).toBe("listeners:updated");
    expect((lastCall[1] as ListenerInfo[]).some((l: ListenerInfo) => l.slack_id === slackId)).toBe(
      true,
    );
  });

  it("broadcasts when listener identity changes without count change", async () => {
    const slackId = crypto.randomUUID();
    const socketId = `s-${slackId}`;

    add(socketId, makeListener(slackId, "Old Name"));
    await Bun.sleep(LISTENER_BROADCAST_DEBOUNCE_MS + 100);

    const callsAfterFirstBroadcast = mockEmit.mock.calls.length;

    addListener(socketId, makeListener(slackId, "New Alias"));
    await Bun.sleep(LISTENER_BROADCAST_DEBOUNCE_MS + 100);

    expect(mockEmit.mock.calls.length).toBeGreaterThan(callsAfterFirstBroadcast);
    const lastCall = mockEmit.mock.calls[mockEmit.mock.calls.length - 1] as unknown[];
    expect(lastCall[0]).toBe("listeners:updated");
    const listeners = lastCall[1] as ListenerInfo[];
    const updated = listeners.find((l) => l.slack_id === slackId);
    expect(updated?.display_name).toBe("New Alias");
  });

  it("updates active listener identity (display name and avatar preference) by slack_id", () => {
    const slackId = crypto.randomUUID();
    const socketA = `sa-${slackId}`;
    const socketB = `sb-${slackId}`;

    add(socketA, makeListener(slackId, "Before"));
    add(socketB, makeListener(slackId, "Before"));

    const changed = updateListenerIdentity(slackId, "After", "fun-emoji");
    expect(changed).toBe(true);

    const updated = getUniqueListeners().find((l) => l.slack_id === slackId);
    expect(updated?.display_name).toBe("After");
    expect(updated?.avatar_style).toBe("fun-emoji");
  });
});
