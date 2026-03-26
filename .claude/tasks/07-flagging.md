# Task 07 — Song Flagging

**Phase:** 1 — Core MVP
**Depends on:** 01 (db-schema), 02 (slack-oauth), 04 (add-song)
**Blocks:** 09 (admin-pages)

---

## Goal

Allow any logged-in user to flag a song they find inappropriate. When a song reaches 5 flags, it is automatically suspended (removed from the active queue) pending admin review.

---

## Rules

- Any authenticated user can flag any song
- Cannot flag your own song
- Cannot flag the same song twice (unique constraint on `flags` table)
- 5 flags = song `status` changes from `active` → `suspended`
- Suspended songs are hidden from all views except admin review
- Admin can: approve removal (set to `blacklisted`) or reinstate (set back to `active`, clear flags)

---

## Server Routes

### Internal API

#### `POST /internal/songs/flag`
- Input: `{ song_id: number, reason?: string }`
- Auth-gated
- Reject if `song.added_by === current_user.slack_id` (own song)
- Reject if flag already exists (user already flagged this song)
- Insert into `flags` table
- Check total flag count for this song
- If count >= 5: update `songs.status = 'suspended'`
- Returns: `{ flag_count: number, suspended: boolean }`

#### `POST /internal/songs/flag-count`
- Input: `{ song_id: number }`
- Returns: `{ count: number }` — how many flags this song has

---

## UI Integration

Flag button appears on:
- **Playlist Queue** (`/playlist`): small flag icon on each row (right side)
- **Voting** (`/voting`): flag icon on each song card (overflow menu or small icon)

Flag button states:
- Default: flag icon, muted color
- Already flagged by me: flag icon, red color, disabled
- Own song: flag icon hidden entirely

On click:
- Show confirmation: "Flag this song as inappropriate?" with optional reason input
- On confirm: call `flagSong(song_id, reason)`
- On success: show "Song flagged. It will be reviewed." toast
- If 5th flag triggers suspension: song disappears from list immediately (optimistic remove)

---

## Web Implementation

### Server function: `flagSong(song_id, reason?)`
- Calls `/internal/songs/flag`
- Invalidates playlist/voting query cache on success

### Flag confirmation modal component
- Reusable modal: "Are you sure you want to flag this song?"
- Optional reason textarea
- Confirm / Cancel buttons

---

## Acceptance Criteria

- [ ] Flag button visible on playlist and voting pages
- [ ] Cannot flag own song (button hidden)
- [ ] Second flag attempt returns error "Already flagged"
- [ ] After 5 flags, song disappears from queue immediately
- [ ] Song `status` in DB = `suspended` after 5 flags
- [ ] Admin can see suspended songs in admin review UI (task 09)
- [ ] `pnpm -r typecheck` passes
