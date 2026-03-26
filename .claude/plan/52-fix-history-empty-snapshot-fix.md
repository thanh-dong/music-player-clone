# Add Integration Test: Full Daily Reset Archive Flow

**Bug description:** No integration test verifies the complete daily reset archive flow end-to-end — seeding songs on a specific date, running the archive/summary/streaks logic, and confirming the history snapshot is correct and retrievable.

**Root cause:** The existing `integration.daily-reset-boundary.test.ts` tests individual pieces (archive query, streaks, queue clear) but never exercises the full chain: seed songs → `buildDailySummary(date)` returns correct summary → archive query captures correct snapshot → `INSERT INTO history` → `updateStreaks(date)` updates users correctly → history endpoint returns the archived data.

**Design Reference:** N/A — pure backend test, no UI changes.

---

## Task 1: Add `integration.daily-reset-full-flow.test.ts`

**File:** `packages/server/src/routes/integration.daily-reset-full-flow.test.ts` (new)

**What:** A single integration test that exercises the complete daily reset archive flow end-to-end:

1. Seed 2 users with known streak state
2. Seed 3 songs on a fixed past date (simulating "yesterday"), with votes
3. Call `buildDailySummary(date)` and assert it returns the correct top song, total count, and most active user
4. Run the archive query (same SQL as `runDailyReset`) and insert into `history`
5. Clear `sort_position` for that date's songs
6. Call `updateStreaks(date)` and verify streak increments/resets
7. Verify the history endpoint returns the correct snapshot with ranks, vote counts, and user names
8. Verify that `buildDailySummary` returns `null` for a different date with no songs (proving the fix works — old bug would have queried `today` which has no songs)

**Expected result:** A comprehensive integration test that would have caught the original bug (empty snapshot on daily reset) and validates the full flow.

## Verification

- `pnpm test:server` — all tests pass (existing + new)
- `pnpm -r typecheck` — no type errors
- `pnpm -r lint` — no lint errors
