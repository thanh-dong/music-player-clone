# Implementation Report: YouTube API Key Rotation (#72)

## Summary

Implemented automatic YouTube API key rotation with reactive strategy: try current key, on `quotaExceeded` mark exhausted, rotate to next key, retry. All state is in-memory and resets on server restart.

## Tasks Completed

### Step 1: Parse multi-key env var
- Added `YOUTUBE_API_KEYS` export to `packages/server/src/lib/config.ts`
- Parses `YOUTUBE_API_KEYS` as comma-separated list, falls back to singular `YOUTUBE_API_KEY`

### Step 2-3: Key rotation manager + `withKeyRotation` helper
- Added to `packages/server/src/lib/youtube.ts`:
  - `getApiKey()` — rotation-aware, skips exhausted keys
  - `markKeyExhausted(key)` — marks key and advances index
  - `hasAvailableKeys()` — checks if any keys remain
  - `resetApiKeys()` — clears exhausted state
  - `_setActiveKeys(keys)` — test helper
  - `withKeyRotation(fn, isQuotaError)` — generic retry wrapper

### Step 4: Updated youtube-search.ts
- `searchYouTubeVideos` wrapped in `withKeyRotation`
- `fetchDurationsByVideoId` accepts `apiKey` parameter, throws `YouTubeQuotaError` on quota errors
- Added `YouTubeQuotaError` class and `isQuotaError` helper

### Step 5: Updated youtube-metadata.ts
- `fetchViaDataApi` accepts `apiKey` parameter, throws `YouTubeQuotaError` on quota errors (previously swallowed)
- `fetchVideoMetadata` wraps Data API call in `withKeyRotation`
- oEmbed fallback unchanged (no API key needed)

### Step 6: Updated fetchPlaylistVideoIds
- Added inner retry loop per page fetch with key rotation
- On `quotaExceeded`: marks key exhausted, retries with next key
- Max retries = number of configured keys

### Step 7: Updated .env.example
- Added `YOUTUBE_API_KEYS` with explanation of comma-separated format
- Kept `YOUTUBE_API_KEY` for backward compatibility

### Step 8: Tests
- Added `describe("key rotation")` block with 7 test cases
- Tests cover: getApiKey, markKeyExhausted, resetApiKeys, hasAvailableKeys, withKeyRotation retry/exhaust/rethrow
- Fixed songs.test.ts to reset key pool when testing missing key scenario

### Step 9: Updated docs
- Added "Multiple API Keys (Optional)" section to `docs/youtube-api-setup.md`
- Covers setup, rotation behavior, capacity planning
- Added troubleshooting row for all-keys-exhausted scenario
- Renumbered subsequent sections

## Deviations from Plan

- Added `_setActiveKeys()` test helper (not in original plan) — needed to properly test rotation state without relying on env var timing
- Fixed pre-existing test in `songs.test.ts` that broke because `getApiKey()` now reads from in-memory key pool rather than raw env var at call time

## Files Modified

| File | Change |
|---|---|
| `packages/server/src/lib/config.ts` | Added `YOUTUBE_API_KEYS` export |
| `packages/server/src/lib/youtube.ts` | Added key rotation state + `withKeyRotation` + updated `fetchPlaylistVideoIds` |
| `packages/server/src/lib/youtube-search.ts` | Wrapped search/duration fetches in `withKeyRotation` |
| `packages/server/src/lib/youtube-metadata.ts` | Wrapped Data API fetch in `withKeyRotation`, throws on quota errors |
| `packages/server/src/lib/youtube.test.ts` | Added 7 key rotation test cases |
| `packages/server/src/routes/songs.test.ts` | Fixed missing-key test to reset key pool |
| `.env.example` | Added `YOUTUBE_API_KEYS` |
| `docs/youtube-api-setup.md` | Added multi-key section, renumbered sections, added troubleshooting row |

## Design Fidelity

N/A — no UI changes in this feature.

## Verification

- `pnpm -r typecheck` — passes
- `pnpm -r lint` — passes (for changed files)
- `pnpm test:server` — 65/65 tests pass

## Known Issues

- None. Feature is fully implemented and tested.
