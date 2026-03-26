import { afterEach, describe, expect, it, jest } from "bun:test";
import { LEADERBOARD_BROADCAST_DEBOUNCE_MS } from "@music-player/shared";

describe("getWeeklyLeaderboard", () => {
  it("returns LeaderboardEntry[] with correct shape", async () => {
    const { getWeeklyLeaderboard } = await import("./broadcast.js");
    const entries = getWeeklyLeaderboard();

    expect(Array.isArray(entries)).toBe(true);

    for (const entry of entries) {
      expect(entry).toEqual(
        expect.objectContaining({
          slack_id: expect.any(String),
          display_name: expect.any(String),
          points: expect.any(Number),
          rank: expect.any(Number),
          streak_days: expect.any(Number),
        }),
      );
    }

    // Ranks should be sequential starting from 1
    for (let i = 0; i < entries.length; i++) {
      expect(entries[i].rank).toBe(i + 1);
    }
  });
});

describe("scheduleDebouncedLeaderboardBroadcast", () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("debounces multiple rapid calls into a single broadcast", async () => {
    const broadcast = await import("./broadcast.js");
    const emitSpy = jest.spyOn(broadcast, "broadcastLeaderboardUpdated");

    // Call 3 times rapidly
    broadcast.scheduleDebouncedLeaderboardBroadcast();
    broadcast.scheduleDebouncedLeaderboardBroadcast();
    broadcast.scheduleDebouncedLeaderboardBroadcast();

    // Should not have emitted yet
    expect(emitSpy).not.toHaveBeenCalled();

    // Wait for debounce to fire
    await new Promise((resolve) => setTimeout(resolve, LEADERBOARD_BROADCAST_DEBOUNCE_MS + 50));

    // Should have emitted exactly once
    expect(emitSpy).toHaveBeenCalledTimes(1);
  });
});
