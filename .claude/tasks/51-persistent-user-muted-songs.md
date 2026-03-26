# Task 51 — Persistent Per-User Muted Songs

**Phase:** 6 — Polish & UX
**Depends on:** 49 (auto-mute-flagged-songs)
**Branch:** `feat/user-nonadmin-canremove-track`

---

## Goal

Replace the localStorage-based scheduled song mute system with a DB-backed per-user muted songs feature. Users can mute songs by `youtube_id` so mutes persist across days, devices, and sessions. When a muted song plays, audio auto-mutes with an unmute banner. Muted song list is returned in the playlist response on every page load.

---

## Database

**V10 migration** — new table:

```sql
CREATE TABLE user_muted_songs (
  user_id    TEXT NOT NULL REFERENCES users(slack_id),
  youtube_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, youtube_id)
);
```

Keyed by `youtube_id` so the same song re-added on a different day remains muted.

---

## Server Routes

### `POST /internal/songs/mute`
- Input: `{ song_id: number }`
- Auth: session-based (authMiddleware)
- Looks up `youtube_id` from `songs` table
- Inserts `(user_id, youtube_id)` into `user_muted_songs` (ON CONFLICT IGNORE)
- Response: `{ success: true, data: { youtube_id } }`

### `POST /internal/songs/unmute`
- Input: `{ youtube_id: string }`
- Auth: session-based (authMiddleware)
- Deletes from `user_muted_songs` where `user_id` and `youtube_id` match
- Response: `{ success: true }`

### Playlist endpoint extension
- When building playlist response, query `user_muted_songs` for the current user
- Add `muted_youtube_ids: string[]` to the response

---

## Client Changes

### Remove
- `packages/web/src/lib/scheduled-song-mutes.ts` (localStorage system)
- All references to `SONG_MUTE_SCHEDULE_UPDATED_EVENT`
- All `readScheduledSongMutes`, `toggleScheduledSongMute`, `removeScheduledSongMute` calls

### New
- `packages/web/src/lib/muted-songs.ts` — server functions `muteSong({ song_id })` and `unmuteSong({ youtube_id })` using `forwardToServer` pattern

### Modified
- **PlaylistQueueSection**: derive `isMuteScheduled` from `muted_youtube_ids` in playlist data
- **NowPlayingBar**: check now-playing song's `youtube_id` against `muted_youtube_ids` → auto-mute. Unmute banner calls `unmuteSong` + invalidates playlist query
- **ScheduleMuteButton + SongActionMenu**: toggle calls server function instead of localStorage
- **Shared types**: add `muted_youtube_ids` to `PlaylistResponse` type

### Unchanged
- Bell icon UI appearance (ScheduleMuteButton, SongActionMenu)
- NowPlayingBar mute banner with "tap to unmute"
- Flag-to-mute flow (separate system)
- Volume control behavior

---

## Acceptance Criteria

- [ ] V10 migration creates `user_muted_songs` table
- [ ] `POST /internal/songs/mute` saves mute by youtube_id for the current user
- [ ] `POST /internal/songs/unmute` removes mute for the current user
- [ ] Playlist response includes `muted_youtube_ids` for the authenticated user
- [ ] Queue bell icon reflects DB mute state (not localStorage)
- [ ] Muting a song persists across page reload
- [ ] Muting a song persists across days (same youtube_id re-added)
- [ ] NowPlayingBar auto-mutes when a muted song plays
- [ ] Unmute banner on NowPlayingBar calls server to unmute
- [ ] localStorage scheduled-song-mutes system fully removed
- [ ] All existing mute UI (bell icon, action menu, banner) works with new backend
