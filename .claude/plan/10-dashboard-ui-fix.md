# Dashboard UI Fix Plan

## Bug Description
Fix all issues documented in `.claude/reports/10-dashboard-ui-report.md`:
1. Semantic label mismatch in header chip ("Playlist resets in" + queue count)
2. `songs_today` and `queue_length` are always identical (same SQL query)
3. Test hardcodes `DAILY_SONG_LIMIT` literal `5` instead of importing the constant
4. `UpNextSongRow` shows `added_by_name` in middle column AND raw Slack ID `added_by` in right column
5. Dynamic import side effect: tests import from `index.ts` which calls `scheduleDailyReset()`

## Root Cause

1. **Label mismatch**: `DashboardHeader` renders `"Playlist resets in"` (designed for a countdown timer) adjacent to `"{N} songs in queue"` (queue count). The label is wrong for the content. Since no countdown logic exists, remove the label and show just the queue count chip.

2. **`queue_length` = `songs_today`**: In `internal.ts` line 1148, `queue_length: songsRow.count` reuses the same `songsRow.count` already used for `songs_today`. These are identical. The `queue_length` stat card is not used in the UI directly (the stat cards show songs_today, total_votes, daily quota, active users), but it is used for the header chip and the "N songs in queue" label in UpNext. The value is correct for that purpose (all active songs today = the queue). No SQL fix needed — but the `DashboardStats` interface should document the distinction, and the duplication is by design.

3. **Test hardcodes**: `dashboard.test.ts` line 35 uses literal `5` instead of `DAILY_SONG_LIMIT`.

4. **Raw Slack ID in UpNextSongRow**: Line 295 of `index.tsx` renders `by @{song.added_by}` (raw Slack ID like `U0123456`). The design spec shows `by @user` meaning the display name. Line 292 already renders `added_by_name` in the middle column. The right column should use `added_by_name` too (just formatted as `by @{added_by_name}`).

5. **Dynamic import side effect**: `index.ts` exports only a default Bun server object. When tests do `await import("../index.js")`, the module runs `scheduleDailyReset()`. Fix by exporting the raw Hono `app` as a named export `honoApp` from `index.ts`, so tests can import it directly without the side effect from the Bun server startup.

## Design Reference
Design file: `designs/screen-1-dashboard.pen`
The "Up Next" song row right column shows `by @user` — this should be the display name.
The header chip shows a timer value — since no timer exists, just show the queue count without the misleading label.

## Fix Tasks

### Task 1: Fix header chip label mismatch
**File:** `packages/web/src/routes/_app/index.tsx`
**Change:** In `DashboardHeader`, remove the `"Playlist resets in"` label span. Only render the chip with the queue count.
**Expected result:** Header chip shows just `"N songs in queue"` without misleading prefix label.

### Task 2: Fix `UpNextSongRow` raw Slack ID
**File:** `packages/web/src/routes/_app/index.tsx`
**Change:** In `UpNextSongRow`, change `by @{song.added_by}` → `by @{song.added_by_name}` so the display name is shown instead of the raw Slack user ID.
**Expected result:** Song rows show `by @DisplayName` in the right column.

### Task 3: Fix test hardcoded `DAILY_SONG_LIMIT`
**File:** `packages/server/src/routes/dashboard.test.ts`
**Change:** Import `DAILY_SONG_LIMIT` from `@music-player/shared` and replace the literal `5` with the constant.
**Expected result:** Test uses `expect(body.data.user_song_limit).toBe(DAILY_SONG_LIMIT)`.

### Task 4: Export Hono app from `index.ts` for cleaner test imports
**File:** `packages/server/src/index.ts`
**Change:** Add `export { app as honoApp }` named export so tests can import the Hono app directly.
**File:** `packages/server/src/routes/dashboard.test.ts`
**Change:** Replace `const { default: app } = await import("../index.js")` with `import { honoApp as app } from "../index.js"` (static import) and update all `app.fetch(new Request(...))` calls to use `app.request(...)` pattern (matching Hono test conventions and avoiding the Bun server default export wrapping).

## Verification Steps
1. `pnpm -r typecheck` — no type errors
2. `pnpm -r lint` — no lint errors
3. `bun test packages/server/src/routes/dashboard.test.ts` — 2/2 tests pass
4. Visual review: header chip shows only queue count, song rows show display names
