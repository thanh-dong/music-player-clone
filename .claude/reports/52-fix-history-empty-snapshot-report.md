# Implementation Report: Fix History Empty Snapshot on Daily Reset

**Plan:** `.claude/plan/52-fix-history-empty-snapshot.md`
**Branch:** `fix/issues-71-history-empty-snapshot`
**Date:** 2026-03-12

## Tasks Completed

### Task 1: Add `yesterdayHCM()` helper to `time.ts`
- Added `yesterdayHCM(): string` function to `packages/server/src/lib/time.ts`
- Added 3 tests in `packages/server/src/lib/time.test.ts`: format check, validity check, 1-day-before-today check
- TDD approach: tests written first, verified failing, then implementation added

### Task 2: Fix `runDailyReset()` to use `yesterdayHCM()`
- Updated import in `packages/server/src/lib/reset-scheduler.ts`
- Changed backward-looking operations to use `yesterday`:
  - `buildDailySummary(yesterday)` — Slack recap now references the completed day
  - Archive query `.all(yesterday)` — snapshot now captures yesterday's songs (not empty)
  - History insert uses `yesterday` as the date key
  - `sort_position` clear targets yesterday's songs
  - `updateStreaks(yesterday)` — streak calculations reference the correct day
- Forward-looking operations kept on `today`:
  - `broadcastQueueReset(today)` — tells clients the new day
  - Reset announcement and `now_playing_id` clear — unchanged

### Task 3: Verification
- Server tests: 54 passed, 0 failed
- Web tests: 93 passed (15 test files)
- Lint: clean (no errors)
- Typecheck: clean for server and web (shared has pre-existing vitest resolution issue)

## Files Modified

| File | Change |
|------|--------|
| `packages/server/src/lib/time.ts` | Added `yesterdayHCM(): string` export (+6 lines) |
| `packages/server/src/lib/time.test.ts` | Added 3 tests for `yesterdayHCM` (+20 lines) |
| `packages/server/src/lib/reset-scheduler.ts` | Import `yesterdayHCM`, use for archive/summary/streaks (~10 lines changed) |

## Deviations from Plan

None. Implementation followed the plan exactly.

## Design Fidelity

N/A — pure backend bug fix, no UI changes.

## Known Issues

- Pre-existing: `pnpm test:shared` fails due to `vitest` not being found in PATH (unrelated to this fix)
- Pre-existing: shared package typecheck warns about vitest types (unrelated)

## Follow-up

- Consider adding an integration test that simulates a daily reset with seeded song data to verify the full archive flow end-to-end
