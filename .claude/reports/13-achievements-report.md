# Achievements Implementation Report

**Plan:** `.claude/plan/13-achievements.md`
**Date:** 2026-02-27

---

## Tasks Completed

### Task 1: Add Achievement types and constants to shared package ✅

- Added `AchievementType` union (`early_bird`, `genre_master`, `streak_keeper`, `crowd_pleaser`, `comeback_kid`, `hot_streak`, `dj_of_week`) to `packages/shared/src/types.ts`
- Added `Achievement` and `AchievementCount` interfaces after the existing `PointEvent` interface
- Added three constants to `packages/shared/src/constants.ts`: `ACHIEVEMENT_GENRE_MASTER_THRESHOLD = 5`, `ACHIEVEMENT_STREAK_KEEPER_THRESHOLD = 5`, `ACHIEVEMENT_HOT_STREAK_CONSECUTIVE = 3`
- Typecheck passed immediately

**Commit:** `642488b feat(shared): add Achievement type, AchievementType union, and achievement constants`

---

### Task 2: Create lib/achievements.ts with check logic ✅

- Created `packages/server/src/lib/achievements.ts` with all seven badge-check functions and public `checkAchievements(trigger, userId?)` API
- Created `packages/server/src/lib/achievements.test.ts` with 10 tests covering all trigger types
- All 10 tests pass

**Deviations from plan:**
- The plan included a `songsBehindAtStart` variable in `checkComebackKid` that was unused (the comment explains the logic pivots to `songsBeforeWithMoreVotes.length`). Added a `void` suppression for lint, which was then removed by auto-fix (biome reformatted the file). The unused variable reference was removed cleanly.
- The `s4` variable in the hot_streak test (intentionally unused — seeds a song with zero votes to provide ranking contrast) needed to be renamed `_s4` to satisfy the biome `noUnusedVariables` lint rule.

**Commit:** `5499539 feat(achievements): add achievement check logic with tests`

---

### Task 3: Add POST /achievements/check and /achievements/user routes ✅

- Added `import type { AchievementCount }` and `import { checkAchievements }` to `packages/server/src/routes/internal.ts`
- Added `achievementCheckSchema` with `.refine()` to enforce `user_id` requirement for `song_submitted` trigger
- Added `POST /achievements/check` and `POST /achievements/user` routes at the end of `internal.ts` before the export
- Created `packages/server/src/routes/internal.achievements.test.ts` with 8 integration tests
- All 8 tests pass in isolation

**Deviations from plan:**
- The plan's test file used `await res.json()` without type casts. TypeScript strict mode (`'body' is of type unknown`) required explicit casts on all `res.json()` calls. All casts follow the `(await res.json()) as { ... }` pattern used by `songs.test.ts` in the same codebase.

**Commit:** `59f8a72 feat(achievements): add POST /achievements/check and /achievements/user routes`

---

### Task 4: Integrate checkAchievements into song submission and daily/weekly resets ✅

- Added `checkAchievements("song_submitted", user.slack_id)` immediately after `awardPoints(...)` in the `songs/add` handler in `internal.ts`
- Added `import { checkAchievements }` to `packages/server/src/lib/reset-scheduler.ts`
- Added `checkAchievements("daily_reset")` after `broadcastQueueReset(today)` in `runDailyReset()`
- Added Monday detection and `checkAchievements("weekly_reset")` call using `toLocaleDateString` with `HCM_TIMEZONE`
- Existing `internal.points-song.test.ts` tests continued to pass

**Commit:** `4a201b7 feat(achievements): trigger achievement checks on song submission and daily/weekly resets`

---

### Task 5: Final validation ✅

Running the full test suite (`bun test packages/server/src`) revealed a test isolation failure: the `early_bird` route test assumed the seeded user was the first submitter of the day, but when run after other test files that also seed songs, other users had already submitted earlier. Fixed by deleting votes and songs for today before seeding the test's song (required deleting votes first due to the `REFERENCES songs(id)` foreign key constraint).

**Fix commit:** `6ea9c2a fix(achievements): fix early_bird route test isolation in full suite`

**Final results:**
- `bun test packages/server/src`: **69 pass, 0 fail** (15 files)
- `pnpm -r typecheck`: **no errors**
- `pnpm lint`: **no errors, no warnings**

---

## Files Created or Modified

| File | Change |
|---|---|
| `packages/shared/src/types.ts` | Added `AchievementType`, `Achievement`, `AchievementCount` |
| `packages/shared/src/constants.ts` | Added 3 achievement threshold constants |
| `packages/server/src/lib/achievements.ts` | **Created** — full badge-check logic |
| `packages/server/src/lib/achievements.test.ts` | **Created** — 10 unit tests |
| `packages/server/src/routes/internal.ts` | Added imports, song submission hook, and 2 achievement routes |
| `packages/server/src/routes/internal.achievements.test.ts` | **Created** — 8 integration tests |
| `packages/server/src/lib/reset-scheduler.ts` | Added daily/weekly achievement trigger hooks |

---

## Known Issues / Follow-up

- `comeback_kid` uses a static approximation (songs submitted before rank-1 with ≥ its final vote count, covering ≥ 50% of today's songs). This is a heuristic — a full implementation would require intra-day rank snapshots.
- No Slack notification is sent when achievements are awarded. If notification on badge earn is desired, that would be a follow-up task.
- Achievement data is not yet surfaced in any UI (leaderboard, profile, etc.). That is out of scope for this plan.
