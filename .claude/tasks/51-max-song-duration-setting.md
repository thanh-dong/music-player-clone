# Task 51 — Max Song Duration Setting

**Phase:** 6 — Admin Controls & Settings
**Depends on:** 30 (admin-settings-song-limit)
**Branch:** `feat/51-max-song-duration-setting`

---

## Goal

Add a configurable maximum song duration setting to the admin settings page. When set, songs exceeding the limit are rejected at both preview time (warning in UI, Add button disabled) and submission time (server-side hard reject). Admins are exempt. If `duration_seconds` is NULL, the check is skipped and the song is allowed. Default is `0` (unlimited).

---

## UI: Admin Settings Page (`/admin/settings`)

Add a third setting card below the existing "Daily Song Limit" card:

- **Label:** "Max Song Duration"
- **Input:** Number field, min `0`, max `3600`
- **Unit display:** minutes (display and input in minutes; store as seconds internally)
- **Helper text:** "Maximum song length in minutes. Set to 0 for no limit."
- **Save button:** Same pattern as existing settings (updates immediately, shows success/error feedback)

Add a preview warning in `AddSongSection.tsx`:

- After song preview loads, if `max_song_duration > 0` and `duration_seconds > max_song_duration`, show an error banner: "This song is too long and cannot be added (X min, limit is Y min)"
- Disable the "Add" button while warning is active

---

## Server Routes

Extend existing settings endpoints (no new routes needed):

- `POST /admin/settings` — include `max_song_duration` in response
- `POST /admin/settings/update` — accept and persist `max_song_duration`
- `POST /internal/songs/add` — enforce duration limit after metadata fetch, before DB insert

---

## Acceptance Criteria

- [ ] `max_song_duration` key added to `app_state` table (default `0`)
- [ ] `AppSettings` type in `shared` extended with `max_song_duration: number`
- [ ] `MAX_SONG_DURATION = 0` constant added to `shared/src/constants.ts`
- [ ] Admin settings page shows "Max Song Duration" input in minutes
- [ ] Saving the setting persists it correctly (stored as seconds)
- [ ] Loading the settings page shows the current value (converted to minutes)
- [ ] Add-song preview shows warning banner when song exceeds limit
- [ ] "Add" button is disabled when preview warning is active
- [ ] Server rejects over-limit songs with a clear error message
- [ ] Admin users bypass the duration check
- [ ] Songs with `duration_seconds = NULL` are allowed through
- [ ] Limit `0` means unlimited — all songs pass
- [ ] Server tests cover: limit=0 (pass), under limit (pass), over limit (reject), null duration (pass), admin bypass (pass)
