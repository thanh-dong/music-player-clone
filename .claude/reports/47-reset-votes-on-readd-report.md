# Implementation Report: Reset Votes on Re-add

**Plan:** `.claude/plan/47-reset-votes-on-readd.md`
**Branch:** `feat/reset-votes-on-readd`

## Tasks Completed

| # | Task | Outcome |
|---|---|---|
| 1 | Write failing tests | Added 3 test cases to `add-song.test.ts` covering vote reset on reactivation |
| 2 | Implement fix in `add-song.ts` | Added `DELETE FROM votes` before auto-vote in `if (existing)` branch |
| 3 | Run tests and verify | 51/51 pass, no regressions |

## Changes

### `packages/server/src/lib/add-song.ts`
- Added one line in the `if (existing)` branch after the `UPDATE songs ... RETURNING *` call:
  ```typescript
  db.prepare("DELETE FROM votes WHERE song_id = ?1").run(song.id);
  ```
- Removed stale comment on the auto-vote `INSERT OR IGNORE` line (comment said "in case a vote already exists" which is no longer possible after the delete).

### `packages/server/src/lib/add-song.test.ts`
- Added `import { todayHCM } from "./time.js"` import
- Added 3 new test cases in a new `describe("addSongCore — vote reset on reactivation")` block:
  1. **Resets vote count to 1** when reactivating a song with 3 stale votes
  2. **Vote belongs to current submitter** (not original owner or stale voters)
  3. **Fresh song add** still starts at 1 vote (regression guard)

## Deviations from Plan
- None. Implementation matched the plan exactly.
- Tests use `if (!result.success) return` (CI-safe skip) consistent with the existing test file's pattern, matching the plan's note about YouTube API unavailability.

## Verification
- `pnpm test:server`: 51 passed, 0 failed
- `pnpm --filter @music-player/server typecheck`: no errors
- `pnpm lint:fix`: 1 formatting fix auto-applied, 0 lint errors remain
- Pre-existing `@music-player/shared` typecheck error (missing `vitest` types) is unrelated to this change
