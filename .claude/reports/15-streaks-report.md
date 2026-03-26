# Streaks Feature Implementation Report

**Plan file:** `.claude/plan/15-streaks.md`
**Date:** 2026-02-27

---

## Tasks Completed

### Task 1: Add `updateStreaks()` to reset-scheduler ✅
- Created `packages/server/src/lib/reset-scheduler.test.ts` with 5 tests
- Added `updateStreaks(date: string): void` to `packages/server/src/lib/reset-scheduler.ts`
- All prepared statements hoisted to module scope
- `updateStreaks(today)` called in `runDailyReset()` before `checkAchievements()`
- 5/5 tests pass
- **Refactor:** Inline `db.prepare()` calls were hoisted to module scope during quality review; `SnapshotRow` type moved to module scope

### Task 2: Extend shared types ✅
- Added `streak_days: number` to `LeaderboardEntry` interface
- Added `user_streak_days: number` to `DashboardStats` interface
- Added `STREAK_DISPLAY_THRESHOLD = 3` constant to `packages/shared/src/constants.ts`

### Task 3: Update leaderboard server route to include `streak_days` ✅
- Added `streak_days` to both SQL queries (period=all and period=week/month) in `POST /leaderboard/rankings`
- Added `streak_days: number` to the `RankingRow` inline type
- Created `packages/server/src/routes/internal.leaderboard.test.ts` — 1/1 test passes
- **Refactor:** SQL interpolation (`dateFilter` template variable) was removed during quality review; replaced with three explicit parameterized prepared statements (one per period)

### Task 4: Update dashboard stats endpoint to include `user_streak_days` ✅
- Added `userStreakRow` query in `POST /dashboard/stats` handler
- Returns `user_streak_days: 0` when unauthenticated, correct value when authenticated
- Created `packages/server/src/routes/internal.dashboard.test.ts` — 2/2 tests pass
- Resolved the pre-existing type error from Task 2

### Task 5: Update leaderboard UI — flame streak badge ✅
- Added `StreakBadge` component to `packages/web/src/routes/_app/leaderboard.tsx`
- Badge shows `Flame` icon + `${days}d` for users with `streak_days >= STREAK_DISPLAY_THRESHOLD`
- Design fidelity: `text-orange-accent`, `bg-surface-elevated`, `rounded-full`, `px-2.5 py-1`
- No changes to `packages/web/src/lib/leaderboard.ts` needed — already had correct server functions

### Task 6: Update dashboard stats UI — streak stat card ✅
- Added 5th `StatCard` with `label="My Streak"` to `StatsRow` in `packages/web/src/routes/_app/index.tsx`
- Grid changed from `grid-cols-4` to `grid-cols-5`
- Value shows `${streak}d` or `"—"` when zero; `valueColor="text-orange-accent"`

### Task 7: Full verification ✅
- 8/8 new streak tests pass (reset-scheduler: 5, leaderboard: 1, dashboard: 2)
- 96/98 total tests pass (2 pre-existing failures in `internal.achievements.test.ts` — FK constraint issue unrelated to streaks)
- `pnpm -r typecheck` — no errors across all packages
- `pnpm lint` — no errors (69 files checked)

---

## Files Created or Modified

| File | Action |
|---|---|
| `packages/server/src/lib/reset-scheduler.ts` | Modified |
| `packages/server/src/lib/reset-scheduler.test.ts` | Created |
| `packages/shared/src/types.ts` | Modified |
| `packages/shared/src/constants.ts` | Modified |
| `packages/server/src/routes/internal.ts` | Modified |
| `packages/server/src/routes/internal.leaderboard.test.ts` | Created |
| `packages/server/src/routes/internal.dashboard.test.ts` | Created |
| `packages/web/src/routes/_app/leaderboard.tsx` | Modified |
| `packages/web/src/routes/_app/index.tsx` | Modified |

---

## Deviations from Plan

1. **`LeaderboardRanking` vs `LeaderboardEntry` types:** The server uses `LeaderboardRanking` (in `packages/shared/src/types.ts`) and the web already had server functions using the correct period values (`"week" | "month" | "all"`) — the plan's example used `"weekly" | "monthly" | "all_time"` which would have failed Zod validation. Implementation matched the actual server schema.

2. **SQL interpolation refactor (Task 3):** The plan showed an approach with a `dateFilter` variable interpolated into SQL. This violated the project's "no SQL interpolation" rule. Replaced with three explicit parameterized prepared statements during the quality review phase.

3. **Streak badge placement (Task 5):** The `StreakBadge` was implemented as a separate named component (`StreakBadge`) rather than inline JSX, which is cleaner and consistent with the existing `AchievementBadge` pattern.

---

## Design Fidelity Notes

- Flame icon: `lucide-react` `Flame` at `size={12}` with `text-orange-accent` (`#FF6B35`) — matches design
- Badge: `rounded-full bg-surface-elevated px-2.5 py-1 gap-1.5` — matches `cornerRadius 24, padding [4,10], gap 6` from design
- Streak card value: `text-orange-accent` — matches design token `$orange-accent`
- Streak count format: `${days}d` — matches design spec

---

## Known Issues / Follow-up

- 2 pre-existing test failures in `internal.achievements.test.ts` (FOREIGN KEY constraint on early_bird test) — unrelated to streaks, existed before this work
- The `StreakBadge` badge renders `bg-surface-elevated` inside a `UserRow` that uses `bg-surface-elevated` for rank #1 rows — the badge may be visually indistinguishable on the first-place row. This is a minor visual concern; a border or outline could differentiate it if needed.
