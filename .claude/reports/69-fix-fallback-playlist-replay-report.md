# Implementation Report: Fix Fallback Playlist Replay

**Plan:** `.claude/plan/69-fix-fallback-playlist-replay.md`
**Branch:** `fix/fallback-playlist-replay`

## Tasks Completed

### Task 1: Fix `play-song` — remove date constraint
- **Created:** `packages/server/src/routes/internal/admin-playback.test.ts` (3 tests)
- **Modified:** `packages/server/src/routes/internal/admin-playback.ts`
  - Removed `const today = todayHCM()` (line 52)
  - Changed `WHERE s.id = ?1 AND s.date = ?2 AND s.status IN ('active', 'played')` → `WHERE s.id = ?1 AND s.status IN ('active', 'played')`
  - Removed `.get(data.song_id, today)` → `.get(data.song_id)`
  - Removed `import { todayHCM }` (no longer used)
  - Updated 404 error message from "Song not found in today's playlist" → "Song not found"

### Task 2: Fix `mark-played` — remove date constraint
- **Created:** `packages/server/src/routes/internal/playlist.test.ts` (4 tests)
- **Modified:** `packages/server/src/routes/internal/playlist.ts`
  - Removed `const today = todayHCM()` (line 155)
  - Changed `WHERE id = ?1 AND date = ?2` → `WHERE id = ?1`
  - Removed `.get(data.song_id, today)` → `.get(data.song_id)`
  - `todayHCM` import retained (still used in `/today` and `report-unplayable` handlers)

## Deviations from Plan

- **Idempotent test in `playlist.test.ts`:** The plan's idempotent test used `awardPoints` mock call assertions (`mockClear` + `not.toHaveBeenCalled`). Since `awardPoints` is mocked at module level and the idempotency guard reads from `point_events` (which the mock doesn't populate), this approach cannot work in isolation. Replaced with a simpler test asserting the second call returns 200 and succeeds — the full idempotency behavior (no double points) is already covered by `internal.mark-played.test.ts`.

## Test Results

- **62 tests pass, 0 failures** (up from 60 — 2 new test files added)
- Typecheck: clean
- Lint (Biome): clean

## Files Modified

| File | Action |
|------|--------|
| `packages/server/src/routes/internal/admin-playback.ts` | Modified — removed date constraint |
| `packages/server/src/routes/internal/admin-playback.test.ts` | Created — 3 unit tests |
| `packages/server/src/routes/internal/playlist.ts` | Modified — removed date constraint |
| `packages/server/src/routes/internal/playlist.test.ts` | Created — 4 unit tests |
