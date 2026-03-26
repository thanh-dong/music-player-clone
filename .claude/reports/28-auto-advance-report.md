# 28 Auto-Advance on Video End — Implementation Report

## Tasks Completed

### Task 1: Server Route — `POST /internal/playlist/mark-played`
- Created `packages/server/src/routes/internal.mark-played.test.ts` with 5 tests
- Added `POINTS_SONG_PLAYED` to shared imports in `internal.ts`
- Added `markPlayedSchema` and route handler: validates input, looks up song by id+today, marks as played, awards points (idempotent), broadcasts queue update
- All 5 tests pass

### Task 2: Update `now-playing` endpoint — fallback to played songs
- Created `packages/server/src/routes/internal.now-playing-fallback.test.ts` with 3 tests
- Refactored `now-playing` route: parameterized status in SQL query, tries `active` first, falls back to `played`
- Added `beforeEach` cleanup in test to delete today's songs (needed due to shared persistent db across test runs — plan didn't account for this)
- All 3 tests pass

### Task 3: Client — `markSongPlayed` server function
- Added `z` import from zod to `packages/web/src/lib/playlist.ts`
- Added `markSongPlayedInput` schema and `markSongPlayed` server function using `createServerFn`/`forwardToServer` pattern

### Task 4: `YoutubePlayer` — add `onEnded` prop
- Added optional `onEnded` prop to `YoutubePlayerProps`
- Wired `onEnd={onEnded}` on the `<YouTube>` component in `packages/web/src/components/YoutubePlayer.tsx`

### Task 5: Dashboard — wire `onEnded` to `markPlayedMutation`
- Added `markSongPlayed` import to dashboard route
- Added `markPlayedMutation` using `useMutation` with query invalidation for `now-playing` and `playlist-today`
- Added `onMarkPlayed` prop to `NowPlayingPanelProps` and `NowPlayingPanel`
- Wired `onEnded={() => onMarkPlayed(song.id)}` on `YoutubePlayer`

### Task 6: Final Verification
- All 8 new tests pass (5 mark-played + 3 now-playing-fallback)
- Typecheck clean across all packages
- Lint: 2 pre-existing errors in `slack.ts` and `vite.config.ts` (unrelated to this feature)

## Deviations from Plan

1. **Test type casts:** Added `as { success: boolean }` casts on `res.json()` calls in test files — plan's test code used untyped `body` which caused TS18046 errors
2. **Test cleanup in fallback tests:** Added `beforeEach` that deletes today's songs/votes — plan assumed clean db state but the persistent shared db had leftover data from prior test runs

## Files Created
- `packages/server/src/routes/internal.mark-played.test.ts`
- `packages/server/src/routes/internal.now-playing-fallback.test.ts`

## Files Modified
- `packages/server/src/routes/internal.ts` (mark-played route + now-playing fallback)
- `packages/web/src/lib/playlist.ts` (markSongPlayed server function)
- `packages/web/src/components/YoutubePlayer.tsx` (onEnded prop)
- `packages/web/src/routes/_app/index.tsx` (markPlayedMutation + wiring)

## Commits
1. `feat(server): add POST /internal/playlist/mark-played route`
2. `feat(server): now-playing falls back to today's played songs when queue empty`
3. `feat(web): add markSongPlayed server function`
4. `feat(web): add onEnded prop to YoutubePlayer`
5. `feat(web): wire onEnded to markPlayed mutation on dashboard`

## Known Issues / Follow-up
- Manual smoke test not performed (requires running dev servers with songs in queue)
- Pre-existing lint errors in `slack.ts` and `vite.config.ts` (formatting) are unrelated
