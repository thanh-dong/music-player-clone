# Realtime Now Playing Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** Broadcast `nowplaying:changed` whenever the current track advances so all connected browser tabs update the "Now Playing" display simultaneously.

**Architecture:** When `checkNowPlaying()` detects a track change, it already posts a Slack notification — this plan adds a parallel `broadcastNowPlayingChanged()` call at that same moment. On the client, `useRealtimeQueue` gets a new handler that calls `queryClient.setQueryData(["now-playing"], song)` to instantly update all tabs without a network refetch.

**Tech Stack:** Socket.IO (`io.emit` server-side, `socket.on` client-side), TanStack Query (`setQueryData`), `@music-player/shared` `SocketEvent` constants.

---

## Key Files

| File | Role |
|------|------|
| `packages/server/src/lib/broadcast.ts` | Add `broadcastNowPlayingChanged()` |
| `packages/server/src/lib/now-playing.ts` | Call `broadcastNowPlayingChanged()` after Slack notify |
| `packages/web/src/hooks/useRealtimeQueue.ts` | Subscribe to `NOWPLAYING_CHANGED`, update query cache |
| `packages/shared/src/types.ts` | `SocketEvent.NOWPLAYING_CHANGED` and `NowPlaying` type (already defined) |

---

### Task 1: Add `broadcastNowPlayingChanged` to broadcast.ts

**Files:**
- Modify: `packages/server/src/lib/broadcast.ts`
- Test: `packages/server/src/lib/broadcast.test.ts` (create or extend if it exists)

This is a pure addition — one new exported function alongside the existing pattern.

**Step 1: Check if a test file already exists**

Run: `ls packages/server/src/lib/broadcast.test.ts 2>/dev/null || echo "NOT FOUND"`

If found, read it first. If not found, create it from scratch.

**Step 2: Write the failing test**

Add to `packages/server/src/lib/broadcast.test.ts`:

```typescript
import { describe, it, expect, mock, beforeEach, afterEach } from "bun:test";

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
      youtube_url: "https://youtube.com/watch?v=abc",
      youtube_id: "abc",
      title: "Test Song",
      thumbnail_url: null,
      added_by: "U123",
      date: "2026-02-27",
      status: "active",
      genre: null,
      created_at: "2026-02-27T10:00:00.000Z",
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
```

**Step 3: Run test to verify it fails**

Run: `bun test packages/server/src/lib/broadcast.test.ts --test-name-pattern "broadcastNowPlayingChanged"`

Expected: FAIL — function does not exist yet.

**Step 4: Implement `broadcastNowPlayingChanged`**

Add to `packages/server/src/lib/broadcast.ts` (after the existing `broadcastQueueReset` function, before `getWeeklyLeaderboard`):

```typescript
export function broadcastNowPlayingChanged(song: Song | null): void {
  io.emit(SocketEvent.NOWPLAYING_CHANGED, song);
}
```

The `Song` type and `SocketEvent` are already imported at the top of `broadcast.ts`. No new imports needed.

**Step 5: Run test to verify it passes**

Run: `bun test packages/server/src/lib/broadcast.test.ts --test-name-pattern "broadcastNowPlayingChanged"`

Expected: PASS

**Step 6: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`

Expected: No errors.

**Step 7: Commit**

```bash
git add packages/server/src/lib/broadcast.ts packages/server/src/lib/broadcast.test.ts
git commit -m "feat(server): add broadcastNowPlayingChanged to broadcast lib"
```

---

### Task 2: Emit broadcast from `checkNowPlaying`

**Files:**
- Modify: `packages/server/src/lib/now-playing.ts`
- Test: `packages/server/src/lib/now-playing.test.ts` (create or extend)

`checkNowPlaying()` currently detects when the top-ranked song changes and posts a Slack notification. This task adds the Socket.IO broadcast at the same moment.

**Context: current `checkNowPlaying` shape** (`packages/server/src/lib/now-playing.ts`):

```typescript
export async function checkNowPlaying(
  poster: (text: string) => Promise<void> = postToMusic,
): Promise<void> {
  const ranked = getRankedSongs();
  if (ranked.length === 0) return;

  const top = ranked[0];
  const previousId = getAppState("now_playing_id");

  if (String(top.id) === previousId) return;

  setAppState("now_playing_id", String(top.id));

  const nameRow = stmtDisplayName.get(top.added_by) as { display_name: string } | null;
  const displayName = nameRow?.display_name ?? top.added_by;
  const text = `🎵 Now Playing: *${top.title}* — added by @${displayName}`;
  await poster(text);
}
```

**Important design note:** The task spec says "emit `null` when the queue is empty". However, `checkNowPlaying()` currently returns early when `ranked.length === 0` without any notification. This task adds the broadcast of `top` (the new now-playing song as a `Song`) alongside the Slack notification. Emitting `null` for empty queue is handled as a future concern (not in scope per the task spec's architecture note — task 19 owns the trigger).

The broadcast should pass `top` as a `Song`. `RankedSong` extends `Song` (it adds `rank` and `vote_count`), so `top` is a valid `Song`.

**Step 1: Check if a test file exists**

Run: `ls packages/server/src/lib/now-playing.test.ts 2>/dev/null || echo "NOT FOUND"`

If it exists, read it first. If not, create from scratch.

**Step 2: Write the failing test**

Create/add to `packages/server/src/lib/now-playing.test.ts`:

```typescript
import { describe, it, expect, mock, beforeEach } from "bun:test";

const broadcastMock = mock(() => {});
const posterMock = mock(async (_text: string) => {});
const getRankedSongsMock = mock(() => []);
const getAppStateMock = mock(() => null);
const setAppStateMock = mock(() => {});
const stmtGetMock = mock(() => null);

mock.module("./broadcast.js", () => ({
  getRankedSongs: getRankedSongsMock,
  broadcastNowPlayingChanged: broadcastMock,
}));
mock.module("./slack-notify.js", () => ({
  getAppState: getAppStateMock,
  setAppState: setAppStateMock,
  postToMusic: posterMock,
}));
mock.module("./db.js", () => ({
  default: {
    prepare: () => ({ get: stmtGetMock }),
  },
}));

const { checkNowPlaying } = await import("./now-playing.js");

const makeSong = (id: number) => ({
  id,
  youtube_url: "https://youtube.com/watch?v=abc",
  youtube_id: "abc",
  title: `Song ${id}`,
  thumbnail_url: null,
  added_by: "U123",
  date: "2026-02-27",
  status: "active",
  genre: null,
  created_at: "2026-02-27T10:00:00.000Z",
  rank: 1,
  vote_count: 5,
});

describe("checkNowPlaying", () => {
  beforeEach(() => {
    broadcastMock.mockClear();
    posterMock.mockClear();
    getRankedSongsMock.mockClear();
    getAppStateMock.mockClear();
    setAppStateMock.mockClear();
    stmtGetMock.mockClear();
  });

  it("broadcasts now-playing song when track changes", async () => {
    const song = makeSong(42);
    getRankedSongsMock.mockReturnValue([song]);
    getAppStateMock.mockReturnValue("99"); // different from song.id
    stmtGetMock.mockReturnValue({ display_name: "Alice" });

    await checkNowPlaying(posterMock);

    expect(broadcastMock).toHaveBeenCalledTimes(1);
    expect(broadcastMock).toHaveBeenCalledWith(song);
  });

  it("does not broadcast when same song is already playing", async () => {
    const song = makeSong(42);
    getRankedSongsMock.mockReturnValue([song]);
    getAppStateMock.mockReturnValue("42"); // same id — no change

    await checkNowPlaying(posterMock);

    expect(broadcastMock).not.toHaveBeenCalled();
  });

  it("does not broadcast when queue is empty", async () => {
    getRankedSongsMock.mockReturnValue([]);

    await checkNowPlaying(posterMock);

    expect(broadcastMock).not.toHaveBeenCalled();
  });
});
```

**Step 3: Run test to verify it fails**

Run: `bun test packages/server/src/lib/now-playing.test.ts --test-name-pattern "broadcasts now-playing"`

Expected: FAIL — `broadcastNowPlayingChanged` not yet called.

**Step 4: Implement the change in `now-playing.ts`**

Add the import and call. The full updated file should look like:

```typescript
import { broadcastNowPlayingChanged, getRankedSongs } from "./broadcast.js";
import db from "./db.js";
import { getAppState, postToMusic, setAppState } from "./slack-notify.js";

const stmtDisplayName = db.prepare("SELECT display_name FROM users WHERE slack_id = ?1");

export async function checkNowPlaying(
  poster: (text: string) => Promise<void> = postToMusic,
): Promise<void> {
  const ranked = getRankedSongs();
  if (ranked.length === 0) return;

  const top = ranked[0];
  const previousId = getAppState("now_playing_id");

  if (String(top.id) === previousId) return;

  setAppState("now_playing_id", String(top.id));

  const nameRow = stmtDisplayName.get(top.added_by) as { display_name: string } | null;
  const displayName = nameRow?.display_name ?? top.added_by;
  const text = `🎵 Now Playing: *${top.title}* — added by @${displayName}`;
  await poster(text);
  broadcastNowPlayingChanged(top);
}
```

Key changes:
1. Import `broadcastNowPlayingChanged` from `./broadcast.js`
2. Call `broadcastNowPlayingChanged(top)` after `await poster(text)`

**Step 5: Run tests to verify all pass**

Run: `bun test packages/server/src/lib/now-playing.test.ts`

Expected: All 3 tests PASS.

**Step 6: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`

Expected: No errors.

**Step 7: Commit**

```bash
git add packages/server/src/lib/now-playing.ts packages/server/src/lib/now-playing.test.ts
git commit -m "feat(server): broadcast nowplaying:changed when track advances"
```

---

### Task 3: Subscribe to `NOWPLAYING_CHANGED` in `useRealtimeQueue`

**Files:**
- Modify: `packages/web/src/hooks/useRealtimeQueue.ts`

The client needs to listen for `NOWPLAYING_CHANGED` and push the payload directly into the query cache for `["now-playing"]`. Using `setQueryData` (rather than `invalidateQueries`) means zero network round-trip — the update is instant.

**Note on type:** The socket event carries `Song | null` (from `SocketEventMap`), but the query cache holds `NowPlaying | null`. These are different types. Looking at `now-playing.ts`: it broadcasts `top` which is a `RankedSong`. The web query at `["now-playing"]` expects `NowPlaying`. Since they're different types, the correct approach is to call `invalidateQueries` (trigger a refetch from the server) rather than `setQueryData` with a mismatched type. This is the safe, correct approach.

**Step 1: Read the current `useRealtimeQueue.ts` and the `NowPlaying` type**

Verify:
- `packages/web/src/hooks/useRealtimeQueue.ts` — confirm current handler structure
- `packages/shared/src/types.ts` — confirm `NowPlaying` interface fields vs `Song` fields

Run: `pnpm -r typecheck` to verify current baseline passes.

**Step 2: Write the failing test**

Web hooks require React testing setup. Check for existing hook tests:

Run: `ls packages/web/src/hooks/*.test.* 2>/dev/null || echo "NO TESTS"`

If no test infrastructure exists for web hooks, skip the unit test and rely on type-check + integration. Proceed to Step 3.

If tests exist, add a test that socket event `NOWPLAYING_CHANGED` triggers query invalidation for `["now-playing"]`.

**Step 3: Implement the change in `useRealtimeQueue.ts`**

Add the handler inline with the existing pattern. The updated file:

```typescript
import type { LeaderboardEntry, RankedSong, Song } from "@music-player/shared";
import { SocketEvent } from "@music-player/shared";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { socket } from "../lib/socket.js";

export function useRealtimeQueue(): { isOffline: boolean } {
  const queryClient = useQueryClient();
  const [isOffline, setIsOffline] = useState(false);

  useEffect(() => {
    // Sync initial connection state after mount to avoid SSR/client mismatch
    setIsOffline(!socket.connected);

    function onQueueUpdated(_songs: RankedSong[]): void {
      queryClient.invalidateQueries({ queryKey: ["playlist", "today"] });
    }

    function onSongAdded(_song: Song): void {
      queryClient.invalidateQueries({ queryKey: ["songs-today"] });
    }

    function onSongRemoved(_payload: { songId: string; reason: string }): void {
      queryClient.invalidateQueries({ queryKey: ["songs-today"] });
      queryClient.invalidateQueries({ queryKey: ["playlist", "today"] });
    }

    function onQueueReset(_payload: { date: string }): void {
      queryClient.invalidateQueries({ queryKey: ["playlist", "today"] });
      queryClient.invalidateQueries({ queryKey: ["songs-today"] });
    }

    function onLeaderboardUpdated(_entries: LeaderboardEntry[]): void {
      queryClient.invalidateQueries({ queryKey: ["leaderboard-rankings"] });
    }

    function onNowPlayingChanged(_song: Song | null): void {
      queryClient.invalidateQueries({ queryKey: ["now-playing"] });
    }

    function onConnect(): void {
      setIsOffline(false);
      queryClient.invalidateQueries({ queryKey: ["songs-today"] });
      queryClient.invalidateQueries({ queryKey: ["playlist", "today"] });
      queryClient.invalidateQueries({ queryKey: ["leaderboard-rankings"] });
    }

    function onDisconnect(): void {
      setIsOffline(true);
    }

    socket.on(SocketEvent.QUEUE_UPDATED, onQueueUpdated);
    socket.on(SocketEvent.SONG_ADDED, onSongAdded);
    socket.on(SocketEvent.SONG_REMOVED, onSongRemoved);
    socket.on(SocketEvent.QUEUE_RESET, onQueueReset);
    socket.on(SocketEvent.LEADERBOARD_UPDATED, onLeaderboardUpdated);
    socket.on(SocketEvent.NOWPLAYING_CHANGED, onNowPlayingChanged);
    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);

    return () => {
      socket.off(SocketEvent.QUEUE_UPDATED, onQueueUpdated);
      socket.off(SocketEvent.SONG_ADDED, onSongAdded);
      socket.off(SocketEvent.SONG_REMOVED, onSongRemoved);
      socket.off(SocketEvent.QUEUE_RESET, onQueueReset);
      socket.off(SocketEvent.LEADERBOARD_UPDATED, onLeaderboardUpdated);
      socket.off(SocketEvent.NOWPLAYING_CHANGED, onNowPlayingChanged);
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
    };
  }, [queryClient]);

  return { isOffline };
}
```

Changes from the current file:
1. Add `onNowPlayingChanged` handler that invalidates `["now-playing"]`
2. Register it with `socket.on(SocketEvent.NOWPLAYING_CHANGED, onNowPlayingChanged)`
3. Deregister it in the cleanup return with `socket.off(SocketEvent.NOWPLAYING_CHANGED, onNowPlayingChanged)`

**Step 4: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`

Expected: No errors. The `Song | null` type of the handler parameter must match `SocketEventMap[SocketEvent.NOWPLAYING_CHANGED]` — it does.

**Step 5: Commit**

```bash
git add packages/web/src/hooks/useRealtimeQueue.ts
git commit -m "feat(web): handle nowplaying:changed in useRealtimeQueue"
```

---

## Acceptance Criteria Verification

After all tasks complete:

1. **Track advance → all tabs update simultaneously**
   - Start two browser tabs on the dashboard
   - Trigger a vote change that causes rank #1 to change
   - Both tabs should update "Now Playing" without manual refresh

2. **Empty queue → idle state**
   - Requires a reset or all songs removed
   - When `ranked.length === 0`, `checkNowPlaying` returns early and no socket event fires (tabs stay at last known state — acceptable per task notes)

3. **Timing — fires alongside Slack notification**
   - In `now-playing.ts`, `broadcastNowPlayingChanged(top)` is called immediately after `await poster(text)` — same call stack

## Notes

- `RankedSong` is a superset of `Song` (adds `rank` and `vote_count` fields). Passing `top: RankedSong` to `broadcastNowPlayingChanged(song: Song | null)` is type-safe.
- The client receives `Song | null` but the `["now-playing"]` cache holds `NowPlaying | null`. Using `invalidateQueries` (rather than `setQueryData`) avoids a type mismatch and lets the server return the correct `NowPlaying` shape with `added_by_name` from the join.
- No new constants or shared types needed — `SocketEvent.NOWPLAYING_CHANGED` is already defined in `packages/shared/src/types.ts`.
