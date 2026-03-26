# Task 52: Fix History Page Empty Snapshot on Daily Reset

**Type:** Bug fix
**Priority:** High
**Status:** Ready for implementation

## Problem

The history page shows 0 songs for previous days because the daily reset archives an empty snapshot.

At midnight HCM, `runDailyReset()` calls `todayHCM()` which returns the **new** day's date (e.g. `"2026-03-12"`), but all songs in the queue were added on the **previous** day (`"2026-03-11"`). The SQL query `WHERE s.date = ?1` matches 0 rows, so an empty `[]` is archived.

The same wrong date is passed to `buildDailySummary()` (Slack recap shows nothing) and `updateStreaks()` (streak calculations reference the wrong day).

## Root Cause

```typescript
// reset-scheduler.ts:157
const today = todayHCM(); // returns "2026-03-12" at midnight, not "2026-03-11"
```

All three functions — archive, summary, streaks — query songs using this date, but songs belong to yesterday.

## Solution

1. **Add `yesterdayHCM()` to `time.ts`** — returns the previous day's date string in HCM timezone
2. **Use `yesterdayHCM()` in `runDailyReset()`** — for archive snapshot, daily summary, and streak updates (the day that just ended)
3. **Keep `todayHCM()` for the new day** — for `broadcastQueueReset()` and clearing `sort_position` (these correctly reference the new day)
4. **Add tests** for `yesterdayHCM()` and the reset date logic

## Affected Files

- `packages/server/src/lib/time.ts` — add `yesterdayHCM()` export
- `packages/server/src/lib/reset-scheduler.ts` — use `yesterdayHCM()` for archive/summary/streaks
- `packages/server/src/lib/time.test.ts` — add `yesterdayHCM()` tests
- `packages/server/src/lib/reset-scheduler.test.ts` — verify streaks use correct date

## Success Criteria

- History page shows correct song count for previous days after daily reset
- Slack daily recap includes the correct songs
- Streak calculations reference songs from the completed day
- Existing tests pass; new tests cover `yesterdayHCM()`

## Reproduction

1. Add songs to the queue during the day
2. Trigger daily reset (midnight HCM or manual trigger)
3. Check History page — previous day should show the archived songs, not 0
