# Comprehensive Socket.IO Coverage Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** Fill all gaps in Socket.IO event coverage so every DB mutation that changes visible state pushes a real-time invalidation to connected clients — eliminating stale-data windows across admin pages, dashboard stats, achievements, and the today-count badge.

**Architecture:** Three new no-payload socket events (`flagged:updated`, `blacklist:updated`, `users:updated`) are added to shared types. Three matching broadcast helpers (demo-aware, invalidate-only pattern) are added to `broadcast.ts`. Each missing server route gets the appropriate broadcast calls. The client hook `useRealtimeQueue` gains listeners for all new events plus fixes for existing partial handlers. Polling intervals for `dashboard-stats`, `now-playing`, and `playlist-today` are relaxed from 30s to 60s since sockets now cover the hot path.

**Tech Stack:** `packages/shared` (SocketEvent const + SocketEventMap), `packages/server/src/lib/broadcast.ts` (new helpers), `packages/server/src/routes/internal.ts` (route mutations), `packages/web/src/hooks/useRealtimeQueue.ts` (client listeners), `packages/web/src/routes/_app.tsx` + `_app/index.tsx` (polling intervals), `packages/shared/src/constants.ts` (new REALTIME_POLL_INTERVAL_MS constant).

---

### Task 1: Add new SocketEvent constants and SocketEventMap entries in shared types

**Files:**
- Modify: `packages/shared/src/types.ts`

**Step 1: Add the three new events to the `SocketEvent` const object**

In `packages/shared/src/types.ts`, find the `SocketEvent` object (line ~360) and add after `AUDIO_ERROR`:

```typescript
export const SocketEvent = {
  QUEUE_UPDATED: "queue:updated",
  SONG_ADDED: "song:added",
  SONG_REMOVED: "song:removed",
  NOWPLAYING_CHANGED: "nowplaying:changed",
  LEADERBOARD_UPDATED: "leaderboard:updated",
  QUEUE_RESET: "queue:reset",
  AUDIO_READY: "audio:ready",
  AUDIO_PAUSED: "audio:paused",
  AUDIO_FINISHED: "audio:finished",
  AUDIO_ERROR: "audio:error",
  FLAGGED_UPDATED: "flagged:updated",
  BLACKLIST_UPDATED: "blacklist:updated",
  USERS_UPDATED: "users:updated",
} as const;
```

**Step 2: Add the three new entries to `SocketEventMap`**

Find `SocketEventMap` (line ~375) and add three no-payload entries:

```typescript
export type SocketEventMap = {
  [SocketEvent.QUEUE_UPDATED]: (songs: RankedSong[]) => void;
  [SocketEvent.SONG_ADDED]: (song: Song) => void;
  [SocketEvent.SONG_REMOVED]: (payload: { songId: string; reason: string }) => void;
  [SocketEvent.NOWPLAYING_CHANGED]: (song: RankedSong | null) => void;
  [SocketEvent.LEADERBOARD_UPDATED]: (entries: LeaderboardEntry[]) => void;
  [SocketEvent.QUEUE_RESET]: (payload: { date: string }) => void;
  [SocketEvent.AUDIO_READY]: (info: AudioStreamInfo) => void;
  [SocketEvent.AUDIO_PAUSED]: (payload: { youtubeId: string; pausedAtSeconds: number }) => void;
  [SocketEvent.AUDIO_FINISHED]: () => void;
  [SocketEvent.AUDIO_ERROR]: (payload: { message: string }) => void;
  [SocketEvent.FLAGGED_UPDATED]: () => void;
  [SocketEvent.BLACKLIST_UPDATED]: () => void;
  [SocketEvent.USERS_UPDATED]: () => void;
};
```

**Step 3: Type-check shared**

Run: `pnpm -r typecheck`
Expected: No errors

**Step 4: Commit**

```bash
git add packages/shared/src/types.ts
git commit -m "feat(shared): add FLAGGED_UPDATED, BLACKLIST_UPDATED, USERS_UPDATED socket events"
```

---

### Task 2: Add three new broadcast helpers to `broadcast.ts`

**Files:**
- Modify: `packages/server/src/lib/broadcast.ts`

**Step 1: Add the three new broadcast functions at the end of the file**

The pattern is identical to existing no-payload helpers — demo-aware emit:

```typescript
export function broadcastFlaggedUpdated(): void {
  if (isDemoContext()) {
    io.to("demo").emit(SocketEvent.FLAGGED_UPDATED);
  } else {
    io.emit(SocketEvent.FLAGGED_UPDATED);
  }
}

export function broadcastBlacklistUpdated(): void {
  if (isDemoContext()) {
    io.to("demo").emit(SocketEvent.BLACKLIST_UPDATED);
  } else {
    io.emit(SocketEvent.BLACKLIST_UPDATED);
  }
}

export function broadcastUsersUpdated(): void {
  if (isDemoContext()) {
    io.to("demo").emit(SocketEvent.USERS_UPDATED);
  } else {
    io.emit(SocketEvent.USERS_UPDATED);
  }
}
```

**Step 2: Type-check**

Run: `pnpm -r typecheck`
Expected: No errors

**Step 3: Commit**

```bash
git add packages/server/src/lib/broadcast.ts
git commit -m "feat(server): add broadcastFlaggedUpdated, broadcastBlacklistUpdated, broadcastUsersUpdated helpers"
```

---

### Task 3: Wire missing broadcasts into server routes — flagged routes

**Files:**
- Modify: `packages/server/src/routes/internal.ts`

**Step 1: Add the new broadcast imports**

Find the existing broadcast import block (lines ~43–51):

```typescript
import {
  broadcastAudioFinished,
  broadcastAudioPaused,
  broadcastNowPlayingChanged,
  broadcastQueueUpdated,
  broadcastSongRemoved,
  getRankedSongs,
  scheduleDebouncedLeaderboardBroadcast,
} from "../lib/broadcast.js";
```

Replace with:

```typescript
import {
  broadcastAudioFinished,
  broadcastAudioPaused,
  broadcastBlacklistUpdated,
  broadcastFlaggedUpdated,
  broadcastNowPlayingChanged,
  broadcastQueueUpdated,
  broadcastSongRemoved,
  broadcastUsersUpdated,
  getRankedSongs,
  scheduleDebouncedLeaderboardBroadcast,
} from "../lib/broadcast.js";
```

**Step 2: Add broadcasts to `/admin/flagged/resolve`**

Find the end of the `flaggedResolve` handler (line ~536). Currently it returns directly after the if/else block. Add broadcasts before the return:

```typescript
  // After the if/else block, before return:
  broadcastFlaggedUpdated();
  broadcastQueueUpdated(getRankedSongs());

  return c.json({ success: true, data: { song_id: data.song_id, action: data.action } });
```

**Step 3: Add broadcasts to `/admin/flagged/bulk-resolve`**

Find the end of the bulk-resolve handler (line ~641). Currently it returns after the `scheduleDebouncedLeaderboardBroadcast()` call. Add broadcasts before the return:

```typescript
  broadcastFlaggedUpdated();
  broadcastQueueUpdated(getRankedSongs());

  return c.json({ success: true, data: { resolved, failed } satisfies BulkResolveResult });
```

**Step 4: Add broadcast to `/songs/unflag`**

Find the end of the unflag handler. After the `DELETE FROM flags` and `SELECT COUNT(*)` lines, before the return, add:

```typescript
  broadcastFlaggedUpdated();

  return c.json({ success: true, data: { flag_count: row.count } });
```

(Locate the exact return statement in `/songs/unflag` at ~line 1289 and add the broadcast before it.)

**Step 5: Run tests for flagged routes**

Run: `bun test packages/server/src/routes/internal.flagged.test.ts packages/server/src/routes/internal.flagged-bulk.test.ts packages/server/src/routes/internal.unflag.test.ts`
Expected: All pass (tests check HTTP status codes; broadcast calls don't affect responses)

**Step 6: Type-check**

Run: `pnpm -r typecheck`
Expected: No errors

**Step 7: Commit**

```bash
git add packages/server/src/routes/internal.ts
git commit -m "feat(server): broadcast flagged:updated on resolve, bulk-resolve, and unflag"
```

---

### Task 4: Wire missing broadcasts into server routes — blacklist and users routes

**Files:**
- Modify: `packages/server/src/routes/internal.ts`

**Step 1: Add broadcast to `/admin/blacklist/songs/add`**

Find the end of the `blacklistSongsAdd` handler (line ~304–316). Currently it calls `broadcastSongRemoved` and `broadcastQueueUpdated`. Add `broadcastBlacklistUpdated()` after those calls:

```typescript
  for (const s of blacklistedSongs) {
    broadcastSongRemoved(String(s.id), SONG_REMOVED_REASON_BLACKLISTED);
  }
  broadcastQueueUpdated(getRankedSongs());
  broadcastBlacklistUpdated(); // ← add this

  return c.json({ ... });
```

**Step 2: Add broadcasts to `/admin/blacklist/songs/remove`**

Find the `blacklistSongsRemove` handler (line ~322–338). Currently it does no broadcast. Add before the return:

```typescript
  db.prepare("DELETE FROM blacklisted_songs WHERE youtube_id = ?1").run(data.youtube_id);

  // Reinstate today's matching songs (only if blacklisted, not suspended)
  db.prepare(
    `UPDATE songs SET status = 'active'
     WHERE youtube_id = ?1 AND date = ?2 AND status = 'blacklisted'`,
  ).run(data.youtube_id, today);

  broadcastBlacklistUpdated();
  broadcastQueueUpdated(getRankedSongs());

  return c.json({ success: true });
```

**Step 3: Add broadcasts to `/admin/blacklist/genres/set`**

Find the `genreSet` handler (~line 367). The `if (data.blocked)` branch already calls `broadcastSongRemoved` and `broadcastQueueUpdated`. Add `broadcastBlacklistUpdated()` at the end of the `if` block. The `else` branch (unblock) currently has no broadcasts — add both:

```typescript
  if (data.blocked) {
    // ... existing upsert + blacklist + broadcastSongRemoved + broadcastQueueUpdated ...
    broadcastBlacklistUpdated(); // ← add here
  } else {
    // ... existing DELETE + UPDATE ...
    broadcastBlacklistUpdated(); // ← add here
    broadcastQueueUpdated(getRankedSongs()); // ← add here
  }
```

**Step 4: Add broadcast to `/admin/users/set-admin`**

Find the `setAdmin` handler (~line 204–230). After the `db.prepare("UPDATE users SET is_admin ...").run(...)` call, before the return, add:

```typescript
  db.prepare("UPDATE users SET is_admin = ?1 WHERE slack_id = ?2").run(
    data.is_admin ? 1 : 0,
    data.target_slack_id,
  );

  broadcastUsersUpdated(); // ← add this

  return c.json({
    success: true,
    data: { slack_id: data.target_slack_id, is_admin: data.is_admin },
  });
```

**Step 5: Run blacklist tests**

Run: `bun test packages/server/src/routes/internal.blacklist.test.ts`
Expected: All pass

**Step 6: Type-check**

Run: `pnpm -r typecheck`
Expected: No errors

**Step 7: Commit**

```bash
git add packages/server/src/routes/internal.ts
git commit -m "feat(server): broadcast blacklist:updated and users:updated on admin mutations"
```

---

### Task 5: Fix client-side invalidation gaps in `useRealtimeQueue`

**Files:**
- Modify: `packages/web/src/hooks/useRealtimeQueue.ts`

**Step 1: Add listeners for the three new events and fix existing partial handlers**

Replace the entire file contents with:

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
    function onQueueUpdated(_songs: RankedSong[]): void {
      queryClient.invalidateQueries({ queryKey: ["playlist-today"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-stats"] });
    }

    function onSongAdded(_song: Song): void {
      queryClient.invalidateQueries({ queryKey: ["songs-today"] });
      queryClient.invalidateQueries({ queryKey: ["songs", "today-count"] });
    }

    function onSongRemoved(_payload: { songId: string; reason: string }): void {
      queryClient.invalidateQueries({ queryKey: ["songs-today"] });
      queryClient.invalidateQueries({ queryKey: ["playlist-today"] });
    }

    function onQueueReset(_payload: { date: string }): void {
      queryClient.invalidateQueries({ queryKey: ["playlist-today"] });
      queryClient.invalidateQueries({ queryKey: ["songs-today"] });
    }

    function onLeaderboardUpdated(_entries: LeaderboardEntry[]): void {
      queryClient.invalidateQueries({ queryKey: ["leaderboard-rankings"] });
      queryClient.invalidateQueries({ queryKey: ["leaderboard-achievements"] });
    }

    function onNowPlayingChanged(song: RankedSong | null): void {
      if (!song) {
        queryClient.setQueryData(["now-playing"], null);
      }
      queryClient.invalidateQueries({ queryKey: ["now-playing"] });
    }

    function onAudioFinished(): void {
      queryClient.setQueryData(["now-playing"], null);
      queryClient.invalidateQueries({ queryKey: ["now-playing"] });
      queryClient.invalidateQueries({ queryKey: ["playlist-today"] });
    }

    function onAudioError(_payload: { message: string }): void {
      queryClient.invalidateQueries({ queryKey: ["now-playing"] });
    }

    function onFlaggedUpdated(): void {
      queryClient.invalidateQueries({ queryKey: ["admin-flagged-songs"] });
    }

    function onBlacklistUpdated(): void {
      queryClient.invalidateQueries({ queryKey: ["blacklisted-songs"] });
      queryClient.invalidateQueries({ queryKey: ["blocked-genres"] });
    }

    function onUsersUpdated(): void {
      queryClient.invalidateQueries({ queryKey: ["admin-users"] });
    }

    function onConnect(): void {
      setIsOffline(false);
      queryClient.invalidateQueries({ queryKey: ["songs-today"] });
      queryClient.invalidateQueries({ queryKey: ["playlist-today"] });
      queryClient.invalidateQueries({ queryKey: ["leaderboard-rankings"] });
    }

    function onDisconnect(): void {
      setIsOffline(true);
    }

    function onConnectError(): void {
      setIsOffline(true);
    }

    socket.on(SocketEvent.QUEUE_UPDATED, onQueueUpdated);
    socket.on(SocketEvent.SONG_ADDED, onSongAdded);
    socket.on(SocketEvent.SONG_REMOVED, onSongRemoved);
    socket.on(SocketEvent.QUEUE_RESET, onQueueReset);
    socket.on(SocketEvent.LEADERBOARD_UPDATED, onLeaderboardUpdated);
    socket.on(SocketEvent.NOWPLAYING_CHANGED, onNowPlayingChanged);
    socket.on(SocketEvent.AUDIO_FINISHED, onAudioFinished);
    socket.on(SocketEvent.AUDIO_ERROR, onAudioError);
    socket.on(SocketEvent.FLAGGED_UPDATED, onFlaggedUpdated);
    socket.on(SocketEvent.BLACKLIST_UPDATED, onBlacklistUpdated);
    socket.on(SocketEvent.USERS_UPDATED, onUsersUpdated);
    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    socket.on("connect_error", onConnectError);

    return () => {
      socket.off(SocketEvent.QUEUE_UPDATED, onQueueUpdated);
      socket.off(SocketEvent.SONG_ADDED, onSongAdded);
      socket.off(SocketEvent.SONG_REMOVED, onSongRemoved);
      socket.off(SocketEvent.QUEUE_RESET, onQueueReset);
      socket.off(SocketEvent.LEADERBOARD_UPDATED, onLeaderboardUpdated);
      socket.off(SocketEvent.NOWPLAYING_CHANGED, onNowPlayingChanged);
      socket.off(SocketEvent.AUDIO_FINISHED, onAudioFinished);
      socket.off(SocketEvent.AUDIO_ERROR, onAudioError);
      socket.off(SocketEvent.FLAGGED_UPDATED, onFlaggedUpdated);
      socket.off(SocketEvent.BLACKLIST_UPDATED, onBlacklistUpdated);
      socket.off(SocketEvent.USERS_UPDATED, onUsersUpdated);
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
      socket.off("connect_error", onConnectError);
    };
  }, [queryClient]);

  return { isOffline };
}
```

Key changes from the original:
- `onQueueUpdated` now also invalidates `["dashboard-stats"]`
- `onSongAdded` now also invalidates `["songs", "today-count"]`
- `onLeaderboardUpdated` now also invalidates `["leaderboard-achievements"]`
- `onNowPlayingChanged` now always calls `invalidateQueries(["now-playing"])` (previously only when song was null)
- Three new handlers: `onFlaggedUpdated`, `onBlacklistUpdated`, `onUsersUpdated`
- Removed unused console.log from `onQueueUpdated`

**Step 2: Type-check**

Run: `pnpm -r typecheck`
Expected: No errors

**Step 3: Lint**

Run: `pnpm lint`
Expected: No errors

**Step 4: Commit**

```bash
git add packages/web/src/hooks/useRealtimeQueue.ts
git commit -m "feat(web): wire new socket events and fix partial invalidation in useRealtimeQueue"
```

---

### Task 6: Add REALTIME_POLL_INTERVAL_MS constant and relax polling intervals

**Files:**
- Modify: `packages/shared/src/constants.ts`
- Modify: `packages/web/src/routes/_app.tsx`
- Modify: `packages/web/src/routes/_app/index.tsx`

**Step 1: Add new constant to shared**

In `packages/shared/src/constants.ts`, add after `PLAYLIST_POLL_INTERVAL_MS` (line 16):

```typescript
export const PLAYLIST_POLL_INTERVAL_MS = 30_000;
/** Polling interval for data covered by socket invalidation — used as a fallback. */
export const REALTIME_POLL_INTERVAL_MS = 60_000;
```

**Step 2: Update `_app.tsx` — now-playing query**

In `packages/web/src/routes/_app.tsx`, the import currently reads:
```typescript
import { PLAYLIST_POLL_INTERVAL_MS } from "@music-player/shared";
```

Change to:
```typescript
import { PLAYLIST_POLL_INTERVAL_MS, REALTIME_POLL_INTERVAL_MS } from "@music-player/shared";
```

Then find the `now-playing` query (~line 132–137):
```typescript
  const { data: nowPlaying, isPending: isNowPlayingPending } = useQuery({
    queryKey: ["now-playing"],
    queryFn: () => fetchNowPlaying(),
    refetchInterval: PLAYLIST_POLL_INTERVAL_MS,
    staleTime: PLAYLIST_POLL_INTERVAL_MS,
  });
```

Change to:
```typescript
  const { data: nowPlaying, isPending: isNowPlayingPending } = useQuery({
    queryKey: ["now-playing"],
    queryFn: () => fetchNowPlaying(),
    refetchInterval: REALTIME_POLL_INTERVAL_MS,
    staleTime: REALTIME_POLL_INTERVAL_MS,
  });
```

**Step 3: Update `_app/index.tsx` — dashboard-stats and playlist-today queries**

In `packages/web/src/routes/_app/index.tsx`, the import currently reads:
```typescript
import { DAILY_SONG_LIMIT, HCM_TIMEZONE, PLAYLIST_POLL_INTERVAL_MS } from "@music-player/shared";
```

Change to:
```typescript
import { DAILY_SONG_LIMIT, HCM_TIMEZONE, PLAYLIST_POLL_INTERVAL_MS, REALTIME_POLL_INTERVAL_MS } from "@music-player/shared";
```

Then find the `dashboard-stats` query (~line 40–45):
```typescript
  const { data: stats } = useQuery({
    queryKey: ["dashboard-stats"],
    queryFn: () => fetchDashboardStats(),
    initialData: loaderData.stats,
    refetchInterval: PLAYLIST_POLL_INTERVAL_MS,
    staleTime: PLAYLIST_POLL_INTERVAL_MS,
  });
```

Change both interval values to `REALTIME_POLL_INTERVAL_MS`.

Then find the `playlist-today` query (~line 47–53):
```typescript
  const { data: playlist } = useSuspenseQuery({
    queryKey: ["playlist-today"],
    queryFn: () => fetchTodayPlaylist(),
    initialData: loaderData.playlist,
    refetchInterval: PLAYLIST_POLL_INTERVAL_MS,
    staleTime: PLAYLIST_POLL_INTERVAL_MS,
  });
```

Change both interval values to `REALTIME_POLL_INTERVAL_MS`.

**Step 4: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 5: Commit**

```bash
git add packages/shared/src/constants.ts packages/web/src/routes/_app.tsx packages/web/src/routes/_app/index.tsx
git commit -m "feat: relax polling intervals to 60s for socket-covered queries"
```

---

### Task 7: Final validation

**Step 1: Run all server tests**

Run: `bun test packages/server/src`
Expected: All pass

**Step 2: Full type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 3: Verify acceptance criteria**

Check each item in the task file `.claude/tasks/38-socket-comprehensive-coverage.md`:

- [ ] `SocketEvent` has `FLAGGED_UPDATED`, `BLACKLIST_UPDATED`, `USERS_UPDATED`
- [ ] `broadcast.ts` has `broadcastFlaggedUpdated`, `broadcastBlacklistUpdated`, `broadcastUsersUpdated` — all demo-aware
- [ ] `/admin/flagged/resolve` (both actions) calls `broadcastFlaggedUpdated` + `broadcastQueueUpdated`
- [ ] `/admin/flagged/bulk-resolve` (both actions) calls `broadcastFlaggedUpdated` + `broadcastQueueUpdated`
- [ ] `/songs/unflag` calls `broadcastFlaggedUpdated`
- [ ] `/admin/blacklist/songs/add` calls `broadcastBlacklistUpdated`
- [ ] `/admin/blacklist/songs/remove` calls `broadcastBlacklistUpdated` + `broadcastQueueUpdated`
- [ ] `/admin/blacklist/genres/set` (block) calls `broadcastBlacklistUpdated`
- [ ] `/admin/blacklist/genres/set` (unblock) calls `broadcastBlacklistUpdated` + `broadcastQueueUpdated`
- [ ] `/admin/users/set-admin` calls `broadcastUsersUpdated`
- [ ] `useRealtimeQueue` handles all three new events
- [ ] `nowplaying:changed` always calls `invalidateQueries(["now-playing"])`
- [ ] `queue:updated` invalidates `["dashboard-stats"]`
- [ ] `leaderboard:updated` invalidates `["leaderboard-achievements"]`
- [ ] `song:added` invalidates `["songs", "today-count"]`
- [ ] `["dashboard-stats"]`, `["now-playing"]`, `["playlist-today"]` use `REALTIME_POLL_INTERVAL_MS` (60s)

**Step 4: Commit if any final fixes were needed**

```bash
git add -p
git commit -m "fix: address final validation issues for socket coverage"
```
