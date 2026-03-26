# Points System Implementation Report

**Plan:** `.claude/plan/12-points-system.md`
**Date:** 2026-02-27
**Status:** Complete

---

## Tasks Completed

| Task | Commit | Status |
|---|---|---|
| Task 1: Add Point Constants to Shared Package | `4699971` | ✅ |
| Task 2: Add point_events Migration | `85259c7` | ✅ |
| Task 3: Add PointEvent Type to Shared Package | `dcb52fe` | ✅ |
| Task 4: Implement awardPoints() Helper | `1de662b` | ✅ |
| Task 5: Hook Points into Song Submission | `eebf9af` | ✅ |
| Task 6: Hook Points into Vote Toggle | `1817b09` | ✅ |
| Task 7: Hook Points into Song Suspension Clawback | `0c14789` | ✅ |
| Task 8: Full Test Suite Pass | — | ✅ |

**Final test run:** 50 pass, 0 fail across 13 files
**Typecheck:** No errors
**Lint:** No errors

---

## Files Created

| File | Purpose |
|---|---|
| `packages/server/src/lib/points.ts` | `awardPoints()` helper — atomic UPDATE+INSERT via transaction |
| `packages/server/src/lib/points.test.ts` | Unit tests for awardPoints (4 tests) |
| `packages/server/src/lib/db-schema.test.ts` | Schema test for point_events table |
| `packages/server/src/routes/internal.points-song.test.ts` | Integration test: +5 on song add |
| `packages/server/src/routes/internal.points-vote.test.ts` | Integration tests: ±2 on vote cast/uncast |
| `packages/server/src/routes/internal.points-suspend.test.ts` | Integration tests: -5 on flagged review removal |

## Files Modified

| File | Change |
|---|---|
| `packages/shared/src/constants.ts` | Added 4 point value constants |
| `packages/shared/src/types.ts` | Added `PointEventReason` union and `PointEvent` interface |
| `packages/server/src/lib/db-schema.ts` | Added SCHEMA_V3 + migration for `point_events` table |
| `packages/server/src/routes/internal.ts` | Imported `awardPoints` + 3 point constants; added 4 `awardPoints` call sites |

---

## Deviations from Plan

### Improvements made beyond plan spec

1. **`awardPoints()` uses a transaction** — The plan's reference implementation had two bare sequential SQL statements. The implementation wraps them in `db.transaction()` for atomicity. Also uses module-level cached prepared statements rather than compiling on each call.

2. **User existence guard in `awardPoints()`** — The plan's reference implementation would throw a FK constraint error if `userId` doesn't exist. A `SELECT 1` existence check was added for graceful handling, satisfying the "does nothing if user_id does not exist" test case.

3. **ESM module-level imports in test files** — The plan's test templates used `require()` inside synchronous helpers. All test files were implemented using module-level `await import()` of the `db` singleton, consistent with the project's ESM-throughout constraint.

4. **`fetch` mock placed at module scope in song test** — The plan placed the mock inside the test body (unsafe on assertion failure). Moved to module scope so it's set before the app import and never leaks.

5. **Vote cast test includes `point_events` audit assertion** — Added verification that the `point_events` row was written with correct `delta` and `ref_id`, not just that `users.points` changed.

6. **Vote uncast test seeds baseline before HTTP calls** — Replaced the mid-test `UPDATE users SET points = 5` pattern with seeding in `beforeEach` then measuring the full two-call delta, making intent clearer.

### Plan corrections

- **Task 7**: The plan referred to `/admin/flagged/review` but the actual route in the codebase is `/admin/flagged/resolve`. The implementation used the correct path.

---

## Design Fidelity Notes

No UI for this task — points system is purely server-side. No `.pen` design file involved.

---

## Known Issues / Follow-up

- **`POINTS_SONG_PLAYED` (+10) not implemented** — Per plan Notes: this requires a scheduled job (Task 13/leaderboard). The constant is defined and ready.
- **Raw delta logged in `point_events`** — When clamping occurs (e.g. deducting 10 from a user with only 3 points), `point_events.delta` records -10 but only -3 was actually deducted. `users.points` is the authoritative balance. If Task 13's leaderboard reconstructs points from `point_events`, this will produce incorrect totals. Needs design decision before Task 13 is planned.
- **No direct blacklist-add clawback** — Per plan Notes: the `/admin/blacklist/songs/add` route does not trigger a clawback. Only the flagged review removal path does. Intentional per plan.
