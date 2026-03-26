# Slack Bot `/add` Command - Implementation Report

## Summary

Successfully implemented the `/add` Slack slash command, allowing users to submit YouTube URLs from Slack's `#music` channel.

## Tasks Completed

### Task 1: Add Constants and Config
- Added `SLACK_SIGNATURE_MAX_AGE_SECONDS = 300` to `packages/shared/src/constants.ts`
- Added `SLACK_SIGNING_SECRET`, `SLACK_BOT_TOKEN`, `SLACK_MUSIC_CHANNEL_ID` config exports to `packages/server/src/lib/config.ts`
- Updated `.env.example` and `.env` with new Slack Bot variables

### Task 2: Extract `addSongCore` from `internal.ts`
- Created `packages/server/src/lib/add-song.ts` with shared `addSongCore()` function and `extractYoutubeId()`
- Refactored `packages/server/src/routes/internal.ts` to use `addSongCore`
- Exported `extractYoutubeId` since the `/songs/preview` route also needs it
- Removed unused `Song` and `POINTS_SONG_SUBMITTED` imports from internal.ts
- Removed unused `broadcastSongAdded` import from internal.ts

### Task 3: Create Slack Signature Verification Utility
- Created `packages/server/src/lib/slack-verify.ts` with HMAC-SHA256 signature verification
- Created `packages/server/src/lib/slack-verify.test.ts` with 5 unit tests
- All tests pass

### Task 4: Create Slack Route Sub-App
- Created `packages/server/src/routes/slack.ts` with `POST /slack/commands/add` handler
- Mounted at `/slack` in `packages/server/src/index.ts`
- Features: signature verification, channel check, user lookup, URL validation, ephemeral responses, public channel messages

### Task 5: Write Integration Tests
- Created `packages/server/src/routes/slack.test.ts` with 8 integration tests
- Tests cover: invalid signature, wrong channel, unregistered user, missing URL, invalid URL, duplicate song, daily limit, blacklisted song

### Task 6: Final Verification
- 113 tests pass (100 existing + 13 new)
- Type-check clean across all 3 packages
- Lint clean (biome)

## Deviations from Plan

1. **`extractYoutubeId` exported** — The plan had it as a private function in `add-song.ts`, but the `/songs/preview` route in `internal.ts` also uses it. Made it an export to avoid duplicating the function.

2. **Blacklist test YouTube ID** — The plan used `blockedVidXYZ` (13 chars) which doesn't match the 11-char YouTube ID regex. Fixed to use `blkVid12345` (11 chars).

3. **Duplicate test YouTube ID** — Changed from hardcoded `dQw4w9WgXcQ` to random UUID-based ID to avoid conflicts with other test data.

## Files Created or Modified

| Action | File |
|--------|------|
| Modified | `packages/shared/src/constants.ts` |
| Modified | `packages/server/src/lib/config.ts` |
| Modified | `.env.example` |
| Modified | `.env` |
| Created | `packages/server/src/lib/add-song.ts` |
| Modified | `packages/server/src/routes/internal.ts` |
| Created | `packages/server/src/lib/slack-verify.ts` |
| Created | `packages/server/src/lib/slack-verify.test.ts` |
| Created | `packages/server/src/routes/slack.ts` |
| Modified | `packages/server/src/index.ts` |
| Created | `packages/server/src/routes/slack.test.ts` |

## Known Issues / Follow-up

- None identified. All tests pass, typecheck and lint clean.
