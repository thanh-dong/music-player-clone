# Implementation Report: Add Song Feature

**Plan:** `.claude/plan/04-add-song.md`
**Date:** 2026-02-26
**Branch:** main

---

## Tasks Completed

### Task 1: Add shared types and constants
- Added `DAILY_SONG_LIMIT`, `PREVIEW_DEBOUNCE_MS`, `RECENT_ADDITIONS_LIMIT` to `packages/shared/src/constants.ts`
- Added `Song`, `SongPreview`, `RecentAddition`, `TodayCount` interfaces to `packages/shared/src/types.ts`
- Commit: `efa3e97`

### Task 2: Add todayHCM() time helper
- Created `packages/server/src/lib/time.ts` with `todayHCM()` function
- Created `packages/server/src/lib/time.test.ts` with 2 tests (TDD)
- Commit: `d5b0553`

### Task 3: Add server routes
- Added 4 POST routes to `packages/server/src/routes/internal.ts`:
  - `/songs/preview` — validates YouTube URL, fetches oEmbed, returns preview
  - `/songs/add` — auth-protected, daily limit check, duplicate check, blacklist check, oEmbed fetch, DB insert
  - `/songs/today-count` — auth-protected, returns user's daily count
  - `/songs/recent` — returns today's recent additions with display names
- Added `extractYoutubeId()` helper function
- Created `packages/server/src/routes/songs.test.ts` with 7 tests (including happy-path)
- Commit: `37b4cf9`, `f3db616` (test fix)

### Task 4: Add web server functions
- Created `packages/web/src/lib/songs.ts` with `previewSong`, `addSong`, `getTodayCount`, `getRecentAdditions`
- All functions proxy to server via `forwardToServer()`
- Commit: `cd6af40`

### Task 5: Build /add route UI
- Created `packages/web/src/routes/add.tsx` with:
  - Auth guard redirecting to /login
  - Debounced URL input with preview
  - Add Song button with mutation
  - Daily counter (X/5)
  - Recent additions sidebar
  - Error/limit states
  - Slack hint text
- Commit: `c6a0145`

### Task 6: Final validation
- All 14 server tests pass
- Type-check passes across all 3 packages
- Lint passes with no errors

---

## Deviations from Plan

1. **Test pattern:** The plan used `mainApp.request(...)` but the codebase pattern is `app.fetch(new Request(...))`. Tests were written following the existing codebase pattern.

2. **Happy-path test:** Added a successful add-song test not in the original plan (caught during spec review). Used random YouTube IDs to avoid duplicate detection across test runs.

3. **Import constant in test:** Used `DAILY_SONG_LIMIT` constant instead of hardcoded `5` in the today-count test assertion (caught during spec review).

---

## Files Created or Modified

| File | Action |
|---|---|
| `packages/shared/src/constants.ts` | Modified — added 3 constants |
| `packages/shared/src/types.ts` | Modified — added 4 interfaces |
| `packages/server/src/lib/time.ts` | Created — todayHCM() helper |
| `packages/server/src/lib/time.test.ts` | Created — 2 tests |
| `packages/server/src/routes/internal.ts` | Modified — added 4 routes + helper |
| `packages/server/src/routes/songs.test.ts` | Created — 7 tests |
| `packages/web/src/lib/songs.ts` | Created — 4 server functions |
| `packages/web/src/routes/add.tsx` | Created — /add page UI |

---

## Known Issues / Follow-up Work

- The `/add` page uses a light theme (gray-50, white cards) which differs from the app's dark theme. May need to be restyled to match the existing dark theme in a future task.
- Route tree (`routeTree.gen.ts`) will auto-regenerate on next `pnpm dev` run to include the new `/add` route.
