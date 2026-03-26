# Implementation Report: Max Song Duration Setting

**Plan:** `.claude/plan/51-max-song-duration-setting.md`
**Date:** 2026-03-11

---

## Tasks Completed

### Task 1: Shared constant and type extensions
- Added `MAX_SONG_DURATION = 0` constant to `packages/shared/src/constants.ts`
- Extended `AppSettings` interface with `max_song_duration: number` in `packages/shared/src/types.ts`
- Extended `SongPreview` interface with `duration_seconds: number | null` in `packages/shared/src/types.ts`

### Task 2: Server-side duration enforcement
- Added `getMaxSongDuration()` helper to `packages/server/src/lib/slack-notify.ts`
- Added duration check in `addSongCore()` in `packages/server/src/lib/add-song.ts` — placed after genre block check, before DB insert
- Created `packages/server/src/lib/add-song-duration.test.ts` with 5 tests covering all acceptance criteria
- **Deviation:** Added `category: null` and explicit `Promise<VideoMetadata | null>` return type to mock to satisfy TypeScript — the plan's mock didn't include `category` which is part of `VideoMetadata`

### Task 3: Server settings routes
- Updated `updateSettingsSchema` in `packages/server/src/routes/internal/admin-users.ts` to include `max_song_duration` (int, 0–21600)
- Updated `GET /settings` handler to return `max_song_duration: getMaxSongDuration()`
- Updated `POST /settings/update` handler to persist and return `max_song_duration`

### Task 4: Preview route and web schema
- Updated `/preview` route in `packages/server/src/routes/internal/songs.ts` to include `duration_seconds` in `SongPreview` response
- Updated `updateSettingsSchema` in `packages/web/src/lib/admin.ts` to include `max_song_duration`
- **Note:** The existing `updateSettings` server function already spreads `data`, so no further changes needed

### Task 5: Admin settings UI
- Added `durationMutation`, `durationInput` state, and `useEffect` initializer to `SettingsPage` in `packages/web/src/routes/_app/admin/settings.tsx`
- Added `handleDurationSubmit` function
- Updated `handleSubmit` and `handleFlagThresholdSubmit` to pass `max_song_duration` (preserving current value)
- Added "Max Song Duration" card between Flag Threshold and YouTube Cookies sections

### Task 6: Preview warning in AddSongSection
- Added `fetchSettings` import and `appSettings` query to `packages/web/src/components/AddSongSection.tsx`
- Added `maxDuration`, `previewDuration`, `isTooLong` computed values
- Updated `isAddDisabled` to include `isTooLong`
- Added warning banner JSX after `isAtLimit` block

---

## Verification

- `pnpm test:server`: 54 passed, 0 failed
- `pnpm --filter @music-player/server typecheck`: no errors
- `pnpm --filter @music-player/web typecheck`: no errors
- `pnpm lint`: no errors (1 pre-existing warning unrelated to this feature)

---

## Files Modified

| File | Change |
|------|--------|
| `packages/shared/src/constants.ts` | Added `MAX_SONG_DURATION` constant |
| `packages/shared/src/types.ts` | Extended `AppSettings` and `SongPreview` |
| `packages/server/src/lib/slack-notify.ts` | Added `getMaxSongDuration()` |
| `packages/server/src/lib/add-song.ts` | Added duration enforcement check |
| `packages/server/src/lib/add-song-duration.test.ts` | Created (new file, 5 tests) |
| `packages/server/src/routes/internal/admin-users.ts` | Extended settings routes |
| `packages/server/src/routes/internal/songs.ts` | Added `duration_seconds` to preview response |
| `packages/web/src/lib/admin.ts` | Updated settings schema |
| `packages/web/src/routes/_app/admin/settings.tsx` | Added Max Song Duration card |
| `packages/web/src/components/AddSongSection.tsx` | Added duration warning |

---

## Known Issues / Follow-up

- None. All acceptance criteria from the task spec are met.
