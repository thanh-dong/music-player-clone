# Implementation Report: Lucky Skip (Data Model Only)

**Plan:** `.claude/plan/16-lucky-skip-model.md`
**Date:** 2026-02-27

---

## Tasks Completed

### Task 1: `isoWeekHCM()` helper
- Added to `packages/server/src/lib/time.ts`
- Returns `"YYYY-Www"` format using Asia/Ho_Chi_Minh timezone
- Uses standard Thursday-based ISO week algorithm

### Task 2: `WEEKLY_SKIP_LIMIT` constant
- Added `WEEKLY_SKIP_LIMIT = 1` to `packages/shared/src/constants.ts`

### Task 3: Skip types
- Added `Skip`, `SkipStatus`, `SkipUseResult` interfaces to `packages/shared/src/types.ts`
- Already re-exported via barrel `packages/shared/src/index.ts`

### Task 4: `POST /internal/skips/use` route
- Added to `packages/server/src/routes/internal.ts`
- Uses `authMiddleware`, `validateBody` with module-scoped Zod schema
- Validates song exists, is active, belongs to today
- Enforces 1-skip-per-ISO-week limit (409 on conflict)
- Returns `{ success: true, data: { skips_remaining: 0 } }`

### Task 5: `POST /internal/skips/status` route
- Added to `packages/server/src/routes/internal.ts`
- Returns `used: true/false` with `iso_week` and optional `skip_song_id`

### Task 6: Playlist query update
- Updated `/playlist/today` SQL to LEFT JOIN `skips` table
- Added `is_skipped` column for ordering (ASC, so skipped songs sort last)
- `is_skipped` excluded from response mapping via destructuring
- Updated local `PlaylistRow` type to include `is_skipped: number`

### Task 7: Skip route tests
- Created `packages/server/src/routes/internal.skips.test.ts`
- 10 tests covering `/skips/use`, `/skips/status`, and playlist ordering
- All tests pass

### Task 8: `isoWeekHCM()` tests
- Appended 2 tests to `packages/server/src/lib/time.test.ts`
- Format validation and week number range check
- All tests pass

### Task 9: Typecheck verification
- `pnpm -r typecheck` passes across all packages
- `pnpm -r lint` clean (no new warnings)

---

## Deviations from Plan

None. All tasks implemented exactly as specified.

---

## Files Created/Modified

| File | Action |
|---|---|
| `packages/server/src/lib/time.ts` | Modified — added `isoWeekHCM()` |
| `packages/server/src/lib/time.test.ts` | Modified — added `isoWeekHCM` tests |
| `packages/shared/src/constants.ts` | Modified — added `WEEKLY_SKIP_LIMIT` |
| `packages/shared/src/types.ts` | Modified — added `Skip`, `SkipStatus`, `SkipUseResult` |
| `packages/server/src/routes/internal.ts` | Modified — added skip routes, updated playlist query |
| `packages/server/src/routes/internal.skips.test.ts` | Created — 10 skip route tests |

---

## Verification Results

- **Typecheck:** `pnpm -r typecheck` — all packages pass
- **Lint:** `pnpm -r lint` — no new warnings in modified files
- **Tests:** 14/14 pass (10 skip + 4 time)

---

## Known Issues / Follow-up

- None identified
