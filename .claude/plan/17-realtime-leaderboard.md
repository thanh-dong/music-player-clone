# Realtime Leaderboard Updates Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** Broadcast `leaderboard:updated` via Socket.IO whenever points are awarded so the leaderboard reflects live changes without polling.

**Architecture:** After each `awardPoints()` call in the server routes, we query the weekly top-20 leaderboard and broadcast it via Socket.IO. A 500ms debounce prevents rapid-fire broadcasts during vote storms. The client listens for the event and invalidates the leaderboard query cache, triggering a re-render with fresh data.

**Tech Stack:** Socket.IO (server emit), TanStack Query (client cache invalidation), bun:sqlite (leaderboard query), shared constants/types

---

## Existing Code Map

These files already exist and are relevant:

| File | Purpose |
|------|---------|
| `packages/shared/src/types.ts:311-329` | `SocketEvent.LEADERBOARD_UPDATED` and `SocketEventMap` already defined |
| `packages/shared/src/types.ts:220-228` | `LeaderboardEntry` type already defined |
| `packages/shared/src/constants.ts` | Points constants, `LEADERBOARD_TOP_N = 20` |
| `packages/server/src/lib/broadcast.ts` | Existing broadcast functions (queue, song added/removed, queue reset) |
| `packages/server/src/lib/points.ts` | `awardPoints()` function |
| `packages/server/src/lib/io.ts` | Socket.IO server singleton |
| `packages/server/src/routes/internal.ts:733` | `awardPoints()` call after song submitted |
| `packages/server/src/routes/internal.ts:809` | `awardPoints()` call after vote removed |
| `packages/server/src/routes/internal.ts:815` | `awardPoints()` call after vote received |
| `packages/server/src/routes/internal.ts:501` | `awardPoints()` call after song suspended clawback |
| `packages/web/src/hooks/useRealtimeQueue.ts` | Existing realtime hook pattern (listens to socket events, invalidates query cache) |
| `packages/web/src/routes/_app/leaderboard.tsx` | Leaderboard UI — query keys: `["leaderboard-rankings", period]`, `["leaderboard-achievements"]` |

---

### Task 1: Add `LEADERBOARD_BROADCAST_DEBOUNCE_MS` constant

**Files:**
- Modify: `packages/shared/src/constants.ts`

**Step 1: Add the constant**

Add after line 62 (`LEADERBOARD_TOP_N`):

```typescript
export const LEADERBOARD_BROADCAST_DEBOUNCE_MS = 500;
```

**Step 2: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 3: Commit**

```bash
git add packages/shared/src/constants.ts
git commit -m "feat(realtime): add LEADERBOARD_BROADCAST_DEBOUNCE_MS constant"
```

---

### Task 2: Add `getWeeklyLeaderboard()` and `broadcastLeaderboardUpdated()` to broadcast.ts

**Files:**
- Modify: `packages/server/src/lib/broadcast.ts`
- Test: `packages/server/src/lib/broadcast-leaderboard.test.ts`

**Context:** The broadcast file currently has `getRankedSongs()` and broadcast functions for queue/song events. We need to add:
1. A `getWeeklyLeaderboard()` function that queries the top 20 weekly leaderboard entries
2. A `broadcastLeaderboardUpdated()` function that emits `LEADERBOARD_UPDATED`
3. A `scheduleDebouncedLeaderboardBroadcast()` function that debounces rapid calls

The weekly query should match the existing weekly rankings SQL from `internal.ts:1384-1400` but return `LeaderboardEntry[]` (not `LeaderboardRanking[]` — no `latest_achievement` needed for the socket payload).

**Step 1: Write the failing test**

Create `packages/server/src/lib/broadcast-leaderboard.test.ts`:

```typescript
import { afterEach, describe, expect, it, jest } from "bun:test";
import { LEADERBOARD_BROADCAST_DEBOUNCE_MS } from "@music-player/shared";

// Must import after mocks if needed, but for broadcast-leaderboard
// we test the debounce logic and query result shape
describe("getWeeklyLeaderboard", () => {
  it("returns LeaderboardEntry[] with rank, slack_id, display_name, avatar_url, points, streak_days", async () => {
    const { getWeeklyLeaderboard } = await import("./broadcast.js");
    const entries = getWeeklyLeaderboard();

    expect(Array.isArray(entries)).toBe(true);
    // With empty DB, should return empty array
    expect(entries).toEqual([]);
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
```

**Step 2: Run test to verify it fails**

Run: `bun test packages/server/src/lib/broadcast-leaderboard.test.ts`
Expected: FAIL — `getWeeklyLeaderboard` and `scheduleDebouncedLeaderboardBroadcast` don't exist

**Step 3: Implement the functions**

Modify `packages/server/src/lib/broadcast.ts`. Add these imports and functions:

Add to the existing imports at the top:

```typescript
import type { LeaderboardEntry, RankedSong, Song } from "@music-player/shared";
import { LEADERBOARD_BROADCAST_DEBOUNCE_MS, LEADERBOARD_TOP_N, SocketEvent } from "@music-player/shared";
```

(Replace the existing `import type` and `import` lines to include the new names. The existing imports are `RankedSong`, `Song` for types and `SocketEvent` for the value import.)

Add these functions after the existing `broadcastQueueReset`:

```typescript
export function getWeeklyLeaderboard(): LeaderboardEntry[] {
  const today = todayHCM();

  type Row = Omit<LeaderboardEntry, "rank">;
  const rows = db
    .prepare(
      `SELECT
         u.slack_id, u.display_name, u.avatar_url, u.streak_days,
         COALESCE(SUM(pe.delta), 0) AS points
       FROM point_events pe
       JOIN users u ON u.slack_id = pe.user_id
       WHERE pe.created_at >= date(?1, 'weekday 1', '-7 days')
         AND pe.delta > 0
       GROUP BY pe.user_id
       ORDER BY points DESC
       LIMIT ?2`,
    )
    .all(today, LEADERBOARD_TOP_N) as Row[];

  return rows.map((row, index) => ({ ...row, rank: index + 1 }));
}

export function broadcastLeaderboardUpdated(entries: LeaderboardEntry[]): void {
  io.emit(SocketEvent.LEADERBOARD_UPDATED, entries);
}

let leaderboardDebounceTimer: ReturnType<typeof setTimeout> | null = null;

export function scheduleDebouncedLeaderboardBroadcast(): void {
  if (leaderboardDebounceTimer) {
    clearTimeout(leaderboardDebounceTimer);
  }
  leaderboardDebounceTimer = setTimeout(() => {
    leaderboardDebounceTimer = null;
    const entries = getWeeklyLeaderboard();
    broadcastLeaderboardUpdated(entries);
  }, LEADERBOARD_BROADCAST_DEBOUNCE_MS);
}
```

**Step 4: Run test to verify it passes**

Run: `bun test packages/server/src/lib/broadcast-leaderboard.test.ts`
Expected: PASS

**Step 5: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors. If lint issues, run `pnpm lint:fix`.

**Step 6: Commit**

```bash
git add packages/server/src/lib/broadcast.ts packages/server/src/lib/broadcast-leaderboard.test.ts
git commit -m "feat(realtime): add debounced leaderboard broadcast with weekly query"
```

---

### Task 3: Wire up broadcast after each `awardPoints()` call in internal.ts

**Files:**
- Modify: `packages/server/src/routes/internal.ts`

**Context:** There are 4 places where `awardPoints()` is called. After each call, we add `scheduleDebouncedLeaderboardBroadcast()`. The debounce ensures that rapid votes only trigger one broadcast per 500ms window.

**Step 1: Add the import**

Add `scheduleDebouncedLeaderboardBroadcast` to the existing broadcast import in `internal.ts`. Find the import line that includes `broadcastQueueUpdated`, `broadcastSongAdded`, etc., and add the new function:

```typescript
import {
  broadcastQueueReset,
  broadcastQueueUpdated,
  broadcastSongAdded,
  broadcastSongRemoved,
  getRankedSongs,
  scheduleDebouncedLeaderboardBroadcast,
} from "../lib/broadcast.js";
```

**Step 2: Add broadcast call after song submitted (line ~733)**

Find the block after `awardPoints(user.slack_id, POINTS_SONG_SUBMITTED, ...)` around line 733. Add `scheduleDebouncedLeaderboardBroadcast()` right after:

```typescript
  awardPoints(user.slack_id, POINTS_SONG_SUBMITTED, "song_submitted", String(song.id));
  checkAchievements("song_submitted", user.slack_id);
  scheduleDebouncedLeaderboardBroadcast();

  broadcastSongAdded(song);
```

**Step 3: Add broadcast call after vote received (line ~815)**

Find the vote toggle block. Add after each `awardPoints` call:

```typescript
  if (existing) {
    db.prepare(`DELETE FROM votes WHERE song_id = ?1 AND user_id = ?2`).run(
      data.song_id,
      user.slack_id,
    );
    awardPoints(song.added_by, -POINTS_VOTE_RECEIVED, "vote_removed", String(data.song_id));
    scheduleDebouncedLeaderboardBroadcast();
  } else {
    db.prepare(`INSERT INTO votes (song_id, user_id) VALUES (?1, ?2)`).run(
      data.song_id,
      user.slack_id,
    );
    awardPoints(song.added_by, POINTS_VOTE_RECEIVED, "vote_received", String(data.song_id));
    scheduleDebouncedLeaderboardBroadcast();
  }
```

**Step 4: Add broadcast call after song suspended clawback (line ~501)**

Find the flagged review block with `awardPoints(song.added_by, POINTS_SONG_SUSPENDED_CLAWBACK, ...)`. Add after:

```typescript
    awardPoints(
      song.added_by,
      POINTS_SONG_SUSPENDED_CLAWBACK,
      "song_suspended_clawback",
      String(data.song_id),
    );
    scheduleDebouncedLeaderboardBroadcast();
```

**Step 5: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 6: Commit**

```bash
git add packages/server/src/routes/internal.ts
git commit -m "feat(realtime): trigger debounced leaderboard broadcast after points changes"
```

---

### Task 4: Add leaderboard listener to `useRealtimeQueue` hook

**Files:**
- Modify: `packages/web/src/hooks/useRealtimeQueue.ts`

**Context:** The existing `useRealtimeQueue` hook follows a pattern: listen to socket events, invalidate query cache. We add a listener for `LEADERBOARD_UPDATED` that invalidates the `["leaderboard-rankings"]` query prefix. This causes all period tabs (week/month/all) to refetch on next access, but only the active tab refetches immediately.

We invalidate rather than `setQueryData` because the socket payload is `LeaderboardEntry[]` (weekly only) but the UI uses `LeaderboardRanking[]` (includes `latest_achievement`). Invalidation triggers a proper refetch that returns the full shape.

**Step 1: Add the import**

The file already imports `SocketEvent`. Add `LeaderboardEntry` to the type imports:

```typescript
import type { LeaderboardEntry, RankedSong, Song } from "@music-player/shared";
```

**Step 2: Add the event listener**

Inside the `useEffect`, add the listener function and socket.on/off calls:

```typescript
    function onLeaderboardUpdated(_entries: LeaderboardEntry[]): void {
      queryClient.invalidateQueries({ queryKey: ["leaderboard-rankings"] });
    }
```

Add after the existing `onQueueReset` function definition.

Then add the `socket.on` call with the others:

```typescript
    socket.on(SocketEvent.LEADERBOARD_UPDATED, onLeaderboardUpdated);
```

And in the cleanup `return` function:

```typescript
    socket.off(SocketEvent.LEADERBOARD_UPDATED, onLeaderboardUpdated);
```

Also, in the `onConnect` handler, add leaderboard invalidation so reconnects also refresh:

```typescript
    function onConnect(): void {
      setIsOffline(false);
      queryClient.invalidateQueries({ queryKey: ["songs-today"] });
      queryClient.invalidateQueries({ queryKey: ["playlist", "today"] });
      queryClient.invalidateQueries({ queryKey: ["leaderboard-rankings"] });
    }
```

**Step 3: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 4: Commit**

```bash
git add packages/web/src/hooks/useRealtimeQueue.ts
git commit -m "feat(realtime): subscribe to leaderboard:updated events and invalidate cache"
```

---

### Task 5: Final verification — type-check, lint, all tests

**Files:** None (verification only)

**Step 1: Run all server tests**

Run: `bun test packages/server/src`
Expected: All tests pass including the new `broadcast-leaderboard.test.ts`

**Step 2: Type-check all packages**

Run: `pnpm -r typecheck`
Expected: No errors

**Step 3: Lint all packages**

Run: `pnpm lint`
Expected: No errors. If issues, run `pnpm lint:fix` and commit the fix.

**Step 4: Final commit (if any lint fixes)**

```bash
git add -A
git commit -m "chore: lint fixes for realtime leaderboard"
```

---

## Acceptance Criteria Checklist

After implementation, verify against the task spec:

- [ ] `broadcastLeaderboardUpdated()` exists in `broadcast.ts` and emits `SocketEvent.LEADERBOARD_UPDATED`
- [ ] Broadcast is debounced (500ms) to avoid rapid-fire DB queries on vote storms
- [ ] Song submitted → `awardPoints` + `scheduleDebouncedLeaderboardBroadcast()`
- [ ] Vote received → `awardPoints` + `scheduleDebouncedLeaderboardBroadcast()`
- [ ] Vote removed → `awardPoints` + `scheduleDebouncedLeaderboardBroadcast()`
- [ ] Song suspended clawback → `awardPoints` + `scheduleDebouncedLeaderboardBroadcast()`
- [ ] Client `useRealtimeQueue` listens for `LEADERBOARD_UPDATED` and invalidates `["leaderboard-rankings"]`
- [ ] Payload contains `LeaderboardEntry[]` with `slack_id`, `display_name`, `avatar_url`, `points`, `rank`, `streak_days`
- [ ] Only weekly leaderboard is broadcast (monthly/all-time use normal HTTP fetches)
- [ ] All tests pass, typecheck clean, lint clean
