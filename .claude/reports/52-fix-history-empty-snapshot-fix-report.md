# Fix Report: Add Integration Test for Full Daily Reset Archive Flow

**Plan:** `.claude/plan/52-fix-history-empty-snapshot-fix.md`
**Branch:** `fix/issues-71-history-empty-snapshot`
**Date:** 2026-03-12

## Bug Description

No integration test verified the complete daily reset archive flow end-to-end. The follow-up from the original fix report recommended adding one.

## Root Cause

Existing `integration.daily-reset-boundary.test.ts` tests individual pieces (archive query, streaks, queue clear) but never chains them together as `runDailyReset()` does.

## Task Completed

### Task 1: Add `integration.daily-reset-full-flow.test.ts`

Created a comprehensive integration test that exercises the full daily reset flow:

1. **Seeds 3 users** with varying streak states (consecutive, gap, inactive)
2. **Seeds 3 songs** on a fixed date with different vote counts (3, 2, 1)
3. **Calls `buildDailySummary(date)`** and verifies top song, total count, most active user
4. **Verifies `buildDailySummary` returns `null`** for a date with no songs (validates the original bug fix)
5. **Runs the archive query** (same SQL as `runDailyReset`) and inserts into history
6. **Clears `sort_position`** and verifies it was nulled
7. **Calls `updateStreaks(date)`** and verifies:
   - Active user with consecutive streak: 3 → 4
   - Active user with gap: reset to 1
   - Inactive user: zeroed to 0
8. **Fetches the history endpoint** and verifies all 3 songs are returned with correct ranks, vote counts, and user names

## Files Modified

| File | Change |
|------|--------|
| `packages/server/src/routes/integration.daily-reset-full-flow.test.ts` | New file — full daily reset archive flow integration test |
| `.claude/plan/52-fix-history-empty-snapshot-fix.md` | Fix plan |

## Design Fidelity

N/A — pure backend integration test, no UI changes.

## Verification Results

- Server tests: **55 passed**, 0 failed (including new test)
- Typecheck: clean
- Lint: clean (2 pre-existing infos in `admin-playlist.test.ts`, unrelated)

## Known Issues

None introduced. Pre-existing lint infos in `admin-playlist.test.ts` remain unchanged.
