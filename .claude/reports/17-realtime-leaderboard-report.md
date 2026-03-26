# Realtime Leaderboard Implementation Report

## Summary

Implemented realtime leaderboard updates via Socket.IO. When points are awarded anywhere in the system, a debounced broadcast sends the weekly top-20 leaderboard entries to all connected clients, which then invalidate their cached leaderboard data to trigger a re-render.

## Tasks Completed

### Task 1: Add LEADERBOARD_BROADCAST_DEBOUNCE_MS constant
- Added `LEADERBOARD_BROADCAST_DEBOUNCE_MS = 500` to `packages/shared/src/constants.ts`
- Outcome: Clean, no issues

### Task 2: Add leaderboard broadcast functions to broadcast.ts
- Added `getWeeklyLeaderboard()` — queries weekly top-20 from `point_events` joined with `users`
- Added `broadcastLeaderboardUpdated()` — emits `LEADERBOARD_UPDATED` via Socket.IO
- Added `scheduleDebouncedLeaderboardBroadcast()` — debounces rapid calls into a single broadcast
- Created `broadcast-leaderboard.test.ts` with 2 tests (shape validation + debounce behavior)
- Outcome: All tests pass

### Task 3: Wire up broadcast after each awardPoints() call
- Added `scheduleDebouncedLeaderboardBroadcast()` at all 4 call sites in `internal.ts`:
  - Song submitted (line ~735)
  - Vote removed (line ~812)
  - Vote received (line ~819)
  - Song suspended clawback (line ~508)
- Outcome: Clean, no issues

### Task 4: Add leaderboard listener to useRealtimeQueue hook
- Added `onLeaderboardUpdated` handler that invalidates `["leaderboard-rankings"]` query cache
- Added leaderboard cache invalidation on socket reconnect (`onConnect`)
- Added proper `socket.on` / `socket.off` lifecycle management
- Outcome: Clean, no issues

### Task 5: Final verification
- Typecheck: All packages pass
- Lint: All packages pass (fixed one formatting issue with long import line)
- Tests: 100/100 pass (2 pre-existing failures in achievements tests unrelated to this feature)

## Deviations from Plan

1. **Test assertion change (Task 2):** The plan expected `getWeeklyLeaderboard()` to return an empty array with an empty DB. However, the test DB has seed data from other tests. Changed the test to validate the return shape (correct fields, sequential ranks) rather than asserting an empty array. This is actually a more robust test.

## Files Created or Modified

| File | Action |
|------|--------|
| `packages/shared/src/constants.ts` | Modified — added `LEADERBOARD_BROADCAST_DEBOUNCE_MS` |
| `packages/server/src/lib/broadcast.ts` | Modified — added 3 new exported functions |
| `packages/server/src/lib/broadcast-leaderboard.test.ts` | Created — 2 tests |
| `packages/server/src/routes/internal.ts` | Modified — added broadcast calls at 4 sites |
| `packages/web/src/hooks/useRealtimeQueue.ts` | Modified — added leaderboard event listener |

## Known Issues / Follow-up

- ~~2 pre-existing test failures in `achievements.test.ts` and `internal.achievements.test.ts` (early_bird award + foreign key constraint)~~ **FIXED** — see below
- Only weekly leaderboard is broadcast; monthly/all-time continue using HTTP fetches (by design)

### Fixed: Achievement test failures

**Bug 1 — `achievements.test.ts` early_bird test:**
Root cause: The `beforeEach` didn't clear today's songs, so songs seeded by other tests made the test user not the first submitter. Fix: Added cleanup of today's songs and FK dependents (votes, flags, skips) in the `beforeEach` block.

**Bug 2 — `internal.achievements.test.ts` FK constraint:**
Root cause: The test deleted votes and songs for today but didn't delete from `flags` and `skips` tables, which also have FK references to `songs(id)`. Fix: Added `DELETE FROM flags` and `DELETE FROM skips` before `DELETE FROM songs`.

**Verification:** 100/100 tests pass, typecheck clean, lint clean.
