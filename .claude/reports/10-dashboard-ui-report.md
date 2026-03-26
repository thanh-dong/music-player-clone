# Dashboard UI Implementation Report

## Tasks Completed

### Task 1: Add DashboardStats type ✅
- Added `DashboardStats` interface to `packages/shared/src/types.ts` after `NowPlaying`
- Fields: `songs_today`, `total_votes`, `user_songs_today`, `user_song_limit`, `active_users`, `queue_length`
- Typecheck passed with no errors

### Task 2: Add POST /internal/dashboard/stats server route ✅
- Created test file `packages/server/src/routes/dashboard.test.ts` with 2 tests
- Added `DashboardStats` to the type imports in `internal.ts`
- Added route with 4 parameterized SQL queries (active songs, votes, user songs, active users)
- Tests pass (2/2), typecheck and lint clean

### Task 3: Add fetchDashboardStats server function ✅
- Added `DashboardStats` to `import type` in `packages/web/src/lib/playlist.ts`
- Added `fetchDashboardStats` server function using `createServerFn({ method: "POST" }).handler()`
- Forwards `session_id` cookie to `/dashboard/stats` endpoint
- Typecheck passed with no errors

### Task 4: Build Dashboard route with loader + auto-refresh ✅
- Replaced placeholder `packages/web/src/routes/_app/index.tsx` with full implementation
- Route loader fires `fetchDashboardStats`, `fetchNowPlaying`, `fetchTodayPlaylist` in parallel
- Three `useSuspenseQuery` hooks with `PLAYLIST_POLL_INTERVAL_MS` (30s) auto-refresh
- Optimistic vote mutation with rollback on error
- Components: `DashboardHeader`, `StatsRow`, `StatCard`, `NowPlayingPanel`, `NpVoteButton`, `UpNextPanel`, `UpNextSongRow`
- Fallback banner when `playlist.is_fallback === true`
- Typecheck and lint passed (lint:fix applied for import order)

## Files Created or Modified

| File | Change |
|---|---|
| `packages/shared/src/types.ts` | Added `DashboardStats` interface |
| `packages/server/src/routes/internal.ts` | Added `DashboardStats` import + `POST /dashboard/stats` route |
| `packages/server/src/routes/dashboard.test.ts` | Created with 2 tests |
| `packages/web/src/lib/playlist.ts` | Added `fetchDashboardStats` server function |
| `packages/web/src/routes/_app/index.tsx` | Full replacement with dashboard implementation |

## Deviations from Plan

1. **Test invocation pattern**: The plan showed `import { app } from "../index.js"` but `index.ts` only has a default export (the Bun server object). The implementer adapted to use `const { default: app } = await import("../index.js")` and `app.fetch(new Request(...))`. Tests pass correctly.

2. **Countdown timer**: The design shows a `"06:42:18"` countdown timer in the header chip. The implementation shows queue count instead (e.g., "4 songs in queue"). No countdown logic exists in the codebase. The static label "Playlist resets in" was kept, creating a semantic mismatch with the queue count.

3. **Lint fix**: Biome reordered imports (`playlist.js` before `voting.js`) in the route file.

## Design Fidelity Notes

The implementation closely follows the `designs/screen-1-dashboard.pen` design:
- ✅ Dark theme with correct design tokens (`bg-page-bg`, `bg-surface`, `bg-surface-elevated`)
- ✅ Header layout: greeting (font-jakarta, 28px, bold) + subtitle + chip on right
- ✅ 4 stat cards in a grid: correct colors (green, white, orange, yellow)
- ✅ Now Playing panel: 380px wide, "NOW PLAYING" label with green dot, artwork (h-240px), title (font-jakarta, 22px), controls row
- ✅ Up Next panel: fills remaining width, "Up Next" header with queue count link, 5 song rows
- ✅ Song rows: thumbnail (48×48), title+artist, added-by + vote badge
- ⚠️ Header chip: shows queue count instead of countdown timer (design showed `"06:42:18"`)

## Known Issues / Follow-up

1. **Semantic label mismatch**: The header shows "Playlist resets in" next to "{N} songs in queue" — the label was designed for a countdown timer, not a queue count. Either implement a countdown timer (requires HCM timezone daily reset time logic) or update the label to match the actual content (e.g., remove "Playlist resets in" text).

2. **`songs_today` and `queue_length` are always identical**: Both fields in `DashboardStats` are populated from the same SQL query (`COUNT(*) WHERE date = today AND status = 'active'`). `queue_length` was presumably intended for a different purpose. Consider either removing it or documenting the distinction clearly.

3. **Test hardcodes `DAILY_SONG_LIMIT`**: `expect(body.data.user_song_limit).toBe(5)` — should import `DAILY_SONG_LIMIT` from shared to avoid silent breakage if the constant changes.

4. **`UpNextSongRow` shows both `added_by_name` and raw Slack ID `added_by`**: The card shows the display name in the middle column and `by @U0123456` (raw Slack ID) in the right column. Verify with design intent — should this show the display name in both places?

5. **Dynamic import side effect in tests**: The test's `await import("../index.js")` triggers `scheduleDailyReset()` on every test run. Consider exporting the raw Hono app as a named export from `index.ts` for cleaner test imports.
