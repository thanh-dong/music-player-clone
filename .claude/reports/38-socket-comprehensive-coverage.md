# Report: Task 38 — Comprehensive Socket.IO Coverage

**Branch:** `feat/38-socket-comprehensive-coverage`
**Status:** Completed
**Date:** 2026-03-04

---

## Task

Fill all gaps in Socket.IO event coverage so every database mutation that changes visible state pushes a real-time invalidation to connected clients. Three new named events were added (`flagged:updated`, `blacklist:updated`, `users:updated`), missing server-side broadcast calls were wired into existing route handlers, client-side invalidation gaps in `useRealtimeQueue` were fixed, and polling intervals for socket-covered queries were relaxed from 30s to 60s.

---

## Commits

| Hash | Message |
|---|---|
| `2cbe4b6` | feat(shared): add FLAGGED_UPDATED, BLACKLIST_UPDATED, USERS_UPDATED socket events |
| `ae2088f` | feat(server): add broadcastFlaggedUpdated, broadcastBlacklistUpdated, broadcastUsersUpdated helpers |
| `84af12c` | feat(server): broadcast flagged:updated, blacklist:updated, users:updated on admin mutations |
| `ce04a95` | feat(web): wire new socket events and fix partial invalidation in useRealtimeQueue |
| `e400a82` | feat: relax polling intervals to 60s for socket-covered queries |

---

## Files Changed

### `packages/shared/src/types.ts`
- Added three constants to the `SocketEvent` object: `FLAGGED_UPDATED: "flagged:updated"`, `BLACKLIST_UPDATED: "blacklist:updated"`, `USERS_UPDATED: "users:updated"`.
- Added three no-payload entries to `SocketEventMap` for the new events.

### `packages/shared/src/constants.ts`
- Added `REALTIME_POLL_INTERVAL_MS = 60_000` constant with a JSDoc comment indicating it is the fallback interval for queries covered by socket invalidation.

### `packages/server/src/lib/broadcast.ts`
- Added three new exported broadcast helpers following the existing demo-aware pattern:
  - `broadcastFlaggedUpdated()` — emits `flagged:updated` to the demo room or globally.
  - `broadcastBlacklistUpdated()` — emits `blacklist:updated` to the demo room or globally.
  - `broadcastUsersUpdated()` — emits `users:updated` to the demo room or globally.

### `packages/server/src/routes/internal.ts`
- Updated the broadcast import to include `broadcastBlacklistUpdated`, `broadcastFlaggedUpdated`, and `broadcastUsersUpdated`.
- `/admin/flagged/resolve`: added `broadcastFlaggedUpdated()` + `broadcastQueueUpdated()` before the return for both the remove and reinstate actions.
- `/admin/flagged/bulk-resolve`: added `broadcastFlaggedUpdated()` + `broadcastQueueUpdated()` before the return.
- `/songs/unflag`: added `broadcastFlaggedUpdated()` before the return.
- `/admin/blacklist/songs/add`: added `broadcastBlacklistUpdated()` after the existing `broadcastQueueUpdated()` call.
- `/admin/blacklist/songs/remove`: added `broadcastBlacklistUpdated()` + `broadcastQueueUpdated()` before the return (route previously had no broadcasts).
- `/admin/blacklist/genres/set` (block branch): added `broadcastBlacklistUpdated()` alongside the existing broadcasts.
- `/admin/blacklist/genres/set` (unblock branch): added `broadcastBlacklistUpdated()` + `broadcastQueueUpdated()` (branch previously had no broadcasts).
- `/admin/users/set-admin`: added `broadcastUsersUpdated()` before the return.

### `packages/web/src/hooks/useRealtimeQueue.ts`
- Added three new event handlers: `onFlaggedUpdated` (invalidates `["admin-flagged-songs"]`), `onBlacklistUpdated` (invalidates `["blacklisted-songs"]` and `["blocked-genres"]`), `onUsersUpdated` (invalidates `["admin-users"]`).
- Registered and unregistered all three new handlers on the socket.
- Fixed `onNowPlayingChanged`: now calls `invalidateQueries(["now-playing"])` unconditionally (previously only `setQueryData(null)` ran for null payloads; non-null payloads triggered no invalidation).
- Fixed `onQueueUpdated`: now also invalidates `["dashboard-stats"]`.
- Fixed `onLeaderboardUpdated`: now also invalidates `["leaderboard-achievements"]`.
- Fixed `onSongAdded`: now also invalidates `["songs", "today-count"]`.

### `packages/web/src/routes/_app.tsx`
- Added `REALTIME_POLL_INTERVAL_MS` to the shared import.
- Changed `refetchInterval` and `staleTime` on the `["now-playing"]` query from `PLAYLIST_POLL_INTERVAL_MS` (30s) to `REALTIME_POLL_INTERVAL_MS` (60s).

### `packages/web/src/routes/_app/index.tsx`
- Added `REALTIME_POLL_INTERVAL_MS` to the shared import.
- Changed `refetchInterval` and `staleTime` on the `["dashboard-stats"]` query from 30s to 60s.
- Changed `refetchInterval` and `staleTime` on the `["playlist-today"]` query from 30s to 60s.

---

## Acceptance Criteria

- [x] `SocketEvent` in shared types includes `FLAGGED_UPDATED`, `BLACKLIST_UPDATED`, `USERS_UPDATED`
- [x] `broadcast.ts` has `broadcastFlaggedUpdated`, `broadcastBlacklistUpdated`, `broadcastUsersUpdated` helpers — all demo-aware
- [x] `/admin/flagged/resolve` (both actions) emits `flagged:updated` + `queue:updated`
- [x] `/admin/flagged/bulk-resolve` (both actions) emits `flagged:updated` + `queue:updated`
- [x] `/songs/unflag` emits `flagged:updated`
- [x] `/admin/blacklist/songs/add` emits `blacklist:updated` (in addition to existing `song:removed` + `queue:updated`)
- [x] `/admin/blacklist/songs/remove` emits `blacklist:updated` + `queue:updated`
- [x] `/admin/blacklist/genres/set` (block) emits `blacklist:updated` (in addition to existing broadcasts)
- [x] `/admin/blacklist/genres/set` (unblock) emits `blacklist:updated` + `queue:updated`
- [x] `/admin/users/set-admin` emits `users:updated`
- [x] `useRealtimeQueue` handles `flagged:updated`, `blacklist:updated`, `users:updated`
- [x] `nowplaying:changed` with non-null payload also calls `invalidateQueries(["now-playing"])`
- [x] `queue:updated` invalidates `["dashboard-stats"]`
- [x] `leaderboard:updated` invalidates `["leaderboard-achievements"]`
- [x] `song:added` invalidates `["songs", "today-count"]`
- [x] `["dashboard-stats"]`, `["now-playing"]`, `["playlist-today"]` polling intervals relaxed to 60s
- [x] `pnpm -r typecheck` passes with no errors
- [x] `pnpm -r lint` passes with no errors

---

## Notes

- The three new broadcast helpers follow the identical demo-aware pattern used by all existing helpers in `broadcast.ts`, with no payload (invalidate-only semantics).
- The `/admin/blacklist/songs/remove` and `/admin/blacklist/genres/set` (unblock) routes were previously entirely missing any socket broadcasts; this was the most impactful gap — admin unblock actions left all clients with stale blacklist and queue state until their next poll cycle.
- The `onNowPlayingChanged` fix addresses a subtle bug where a song transitioning to now-playing would not trigger a client-side refetch because the non-null branch only called `setQueryData` without also invalidating, leaving dependent consumers potentially stale.
- `REALTIME_POLL_INTERVAL_MS` was added to `@music-player/shared` as a named constant rather than inlining `60_000` at each call site, consistent with the existing `PLAYLIST_POLL_INTERVAL_MS` convention. The old 30s constant remains in use for queries not covered by socket events.

---

## Known Issues / Follow-up

### From Code Review (2026-03-04)

#### Completeness: COMPLETE

All 25 acceptance criteria verified against source files. Every broadcast call site, query key, and listener registration/cleanup is correctly implemented.

#### Standards: RESOLVED

**Issue 1 — FIXED (2026-03-04):**
- `packages/web/src/hooks/useRealtimeQueue.ts` — Added `admin-flagged-songs`, `blacklisted-songs`, `blocked-genres`, and `admin-users` to `onConnect`'s invalidation list so admin panels are flushed on socket reconnect.

**Issue 2 — FIXED (2026-03-04):**
- `packages/web/src/routes/_app/leaderboard.tsx` and `packages/web/src/routes/_app/history.tsx` — Replaced hardcoded `staleTime: 60_000` literals with `REALTIME_POLL_INTERVAL_MS` constant.

**Issue 3 — Intentionally skipped (pre-existing architectural decision):**
- `packages/server/src/lib/broadcast.ts` — `broadcastAudioReady`, `broadcastAudioPaused`, `broadcastAudioFinished`, `broadcastAudioError` call `io.emit()` directly without the `isDemoContext()` guard. This is a deliberate pre-existing architectural choice; audio events are global by design.

**Issue 4 — Intentionally skipped (pre-existing, low value):**
- `packages/server/src/routes/internal.ts` has both `validate()` (async, reads from request) and `validateBody()` (sync, takes pre-parsed body). The two serve distinct call signatures and unifying them adds complexity without meaningful benefit.
