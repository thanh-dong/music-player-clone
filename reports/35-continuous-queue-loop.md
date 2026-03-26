# Task 35 — Continuous Queue Loop: Implementation Report

**Branch:** `feat/35-continuous-queue-loop`
**Date:** 2026-03-04
**Status:** Complete — tests pass, typecheck clean, lint clean

---

## Goal

Replace the "played/replay" status model with a continuous looping queue. When a song finishes, its votes are deleted (resetting vote count to 0) so it sinks to the bottom of the active queue and stays `status = 'active'` for re-voting. Points are awarded only on a song's first play, deduplicated via `point_events`.

---

## Changes

### `packages/server/src/lib/audio-advance.ts`
- Removed `UPDATE songs SET status = 'played'` — song stays `'active'`
- Replaced unconditional `awardPoints()` with deduplication check: only awards if no prior `song_played` event exists in `point_events` for this song
- Added `DELETE FROM votes WHERE song_id = ?1` — resets vote count to 0, sinking the song to queue bottom

### `packages/server/src/lib/audio-advance.test.ts` *(new)*
- 5 tests covering: song stays active, votes deleted, points awarded on first play, points not re-awarded on replay, graceful no-op when no active songs

### `packages/shared/src/types.ts`
- Removed `is_replay: boolean` from `PlaylistResponse` interface

### `packages/server/src/routes/internal.ts`
- `POST /playlist/mark-played`: updated to delete votes instead of setting `status = 'played'`; idempotency now tracked via `point_events`
- `POST /playlist/today`: removed replay fallback tier (query for `status = 'played'` songs and `is_replay: true` response)
- `POST /playlist/skip-replay`: route removed entirely
- `skipReplaySchema`: removed
- `POST /dashboard/stats`: removed `replayRow` query; `replay_count` now hardcoded to `0`
- Removed all `is_replay` fields from `PlaylistResponse` object literals
- Removed unused `getAppState` import

### `packages/server/src/routes/internal.mark-played.test.ts`
- Updated for new behavior: verifies song stays `'active'`, votes are deleted, points awarded on first play, idempotent on double-call

### `packages/server/src/routes/internal.playlist-replay.test.ts` *(deleted)*
- Replay endpoint no longer exists

### `packages/web/src/components/PlaylistQueueSection.tsx`
- Removed `ReplayBanner` component
- Removed `ReplayConfirmModal` component
- Removed `replayConfirmSong` state and `handleConfirmReplay` function
- Removed `isReplay` prop from `PlaylistQueueRowProps` and all usages
- Simplified `handlePlaySong` — no longer checks for replay confirm flow
- Removed `Repeat` and `AlertTriangle` from lucide-react imports

### `packages/web/src/lib/playlist.ts`
- Removed `skipReplaySong` server function and `skipReplaySongInput` schema
- Removed `force_replay` from `playSongInput` schema and `forwardToServer` call

### `packages/web/src/hooks/usePlayController.ts`
- Removed `forceReplay` parameter from `play()` function

---

## Commits

| Hash | Message |
|------|---------|
| `ab32b55` | feat: reset votes on song finish instead of marking played |
| `dbe71b8` | feat: remove is_replay from PlaylistResponse type |
| `98d1da4` | feat: remove replay mode routes and playlist fallback tier |
| `b80076b` | feat: remove replay mode UI and skipReplaySong server function |
| `460f798` | chore: remove unused getAppState import from internal.ts |

---

## Verification

| Check | Result |
|-------|--------|
| `audio-advance.test.ts` | 5/5 pass |
| `internal.mark-played.test.ts` | 6/6 pass |
| `pnpm -r typecheck` | 0 errors |
| `pnpm -r lint` | 0 errors, 0 warnings |

---

## Acceptance Criteria

- [x] When a song finishes, all its votes are deleted and it stays `active`
- [x] The queue re-orders with the just-played song at the bottom (0 votes)
- [x] +10 points awarded only if no prior `song_played` event exists for that song
- [x] When all songs have 0 votes, the oldest song becomes rank #1 and auto-advances
- [x] No "Replay Mode" banner appears in the UI
- [x] `POST /playlist/today` never returns `is_replay: true`
- [x] `POST /playlist/skip-replay` is removed (returns 404)
- [x] TypeScript typechecks pass
- [x] Lint passes
