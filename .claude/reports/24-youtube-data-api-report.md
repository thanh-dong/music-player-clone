# YouTube Data API Integration — Implementation Report

## Summary

Replaced oEmbed with YouTube Data API v3 for video metadata, adding embeddability checks, duration tracking, and genre auto-detection. Falls back to oEmbed when `YOUTUBE_API_KEY` is not set.

## Tasks Completed

### Task 1: Add YouTube API key to environment config
- Added `YOUTUBE_API_KEY` to `.env.example`
- Added optional config export in `config.ts`

### Task 2: Create `youtube.ts` module
- Created `packages/server/src/lib/youtube.ts` with:
  - `fetchVideoMetadata()` — tries Data API first, falls back to oEmbed
  - `parseISO8601Duration()` — converts ISO 8601 durations to seconds
  - `VideoMetadata` interface with `embeddable`, `duration_seconds`, `category`, `tags`
  - YouTube category ID → name mapping
- Created `packages/server/src/lib/youtube.test.ts` with 11 tests covering:
  - Data API success (embeddable/non-embeddable)
  - Video not found
  - Data API failure with oEmbed fallback
  - oEmbed-only mode (no API key)
  - Duration parsing edge cases
- Used `getApiKey()` helper to read env var at call time (not import time) for test compatibility

### Task 3: Update preview route for embeddability check
- Replaced inline oEmbed in `/songs/preview` with `fetchVideoMetadata()`
- Added embeddability gate: returns 400 with user-friendly error when `embeddable === false`
- Updated `songs.test.ts` mock to handle Data API calls
- Added 2 new test cases: successful preview + non-embeddable rejection

### Task 4: Update `addSongCore` to use `fetchVideoMetadata`
- Replaced inline oEmbed fetch with `fetchVideoMetadata()`
- Added genre auto-detection: matches YouTube tags against `DEFAULT_GENRE_LIST` (case-insensitive), returns canonical genre name
- Moved blocked genre check after genre detection (covers both user-provided and auto-detected genres)
- Added test for genre auto-detection from tags

### Task 5: Add `duration_seconds` to types, DB, and queries
- Added `duration_seconds: number | null` to `Song`, `PlaylistSong`, and `NowPlaying` interfaces
- Added DB migration (V5): `ALTER TABLE songs ADD COLUMN duration_seconds INTEGER`
- Updated `addSongCore` INSERT to include `duration_seconds`
- Updated playlist/today SQL query (active + replay) to select `s.duration_seconds`
- Updated now-playing SQL query (both locations) to select `s.duration_seconds`

### Task 6: Display duration in playlist queue UI
- Created `packages/web/src/lib/format.ts` with `formatDuration()` utility
- Replaced hardcoded `-:--` in `playlist.tsx` with `formatDuration(song.duration_seconds)`

### Task 7: Final verification
- All 26 relevant tests pass (youtube.test.ts + songs.test.ts + now-playing.test.ts)
- Typecheck passes across all 3 packages
- Lint passes across all 3 packages

## Files Created
- `packages/server/src/lib/youtube.ts`
- `packages/server/src/lib/youtube.test.ts`
- `packages/web/src/lib/format.ts`

## Files Modified
- `.env.example`
- `packages/server/src/lib/config.ts`
- `packages/server/src/lib/add-song.ts`
- `packages/server/src/lib/db-schema.ts`
- `packages/server/src/routes/internal.ts`
- `packages/server/src/routes/songs.test.ts`
- `packages/shared/src/types.ts`
- `packages/web/src/routes/_app/playlist.tsx`

## Deviations from Plan
- Genre detection returns canonical name from `DEFAULT_GENRE_LIST` (e.g., "Rock") instead of raw YouTube tag (e.g., "rock") for consistency
- Added `getApiKey()` helper in `youtube.ts` to read env var at call time instead of import time, fixing module caching issues in Bun test runner
- Plan said to expect `"rock"` in genre test; implementation returns `"Rock"` (canonical from genre list)

## Known Issues / Follow-up
- Other test files have pre-existing failures when running `bun test packages/server/src` (unrelated to this change — `io.bind` and module initialization errors)
- Duration only shows for newly added songs (existing songs have `duration_seconds = NULL`)
- No backfill mechanism for existing songs' durations
