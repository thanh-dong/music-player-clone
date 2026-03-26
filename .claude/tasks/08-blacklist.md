# Task 08 — Blacklist & Genre Control

**Phase:** 1 — Core MVP
**Depends on:** 01 (db-schema), 03 (admin-bootstrap)
**Blocks:** 09 (admin-pages)

---

## Goal

Admin-only feature to permanently block individual songs and toggle genre blocks. Blocked content is rejected at song submission time and removed from the active queue immediately on block.

---

## UI: Screen 6 — Blacklist (`/admin/blacklist`)

From the design:
- Left panel: "Blocked Songs" list
  - Each row: thumbnail, title, "Blocked by @user · reason" subtitle, unblock button
  - "Block Song" button at top right
- Right panel: "Blocked Genres" toggles
  - Genre name + on/off toggle
  - "Allowed Genres" chips shown at bottom

---

## Blacklist Rules

- Admin-only access
- Blocking a song: adds to `blacklisted_songs`, immediately sets all matching `songs.status = 'blacklisted'` for today
- Unblocking a song: removes from `blacklisted_songs`, reinstates today's matching songs to `active` (if not also suspended)
- Genre block: adds to `blocked_genres`
- Genre unblock: removes from `blocked_genres`
- Genre matching: case-insensitive match on `songs.genre` field (Phase 4 will auto-populate genre; Phase 1 is manual)

---

## Server Routes

### Internal API (admin-gated)

#### `POST /internal/admin/blacklist/songs/list`
- Returns all `blacklisted_songs` rows

#### `POST /internal/admin/blacklist/songs/add`
- Input: `{ youtube_id: string, title: string, reason?: string }`
- Inserts into `blacklisted_songs`
- Updates today's matching songs: `status = 'blacklisted'` where `youtube_id = ?`
- Returns added row

#### `POST /internal/admin/blacklist/songs/remove`
- Input: `{ youtube_id: string }`
- Deletes from `blacklisted_songs`
- Reinstates today's matching songs: `status = 'active'` where `youtube_id = ?` AND `status = 'blacklisted'`
- Returns success

#### `POST /internal/admin/blacklist/genres/list`
- Returns all `blocked_genres` rows

#### `POST /internal/admin/blacklist/genres/set`
- Input: `{ genre: string, blocked: boolean }`
- If `blocked = true`: insert into `blocked_genres`
- If `blocked = false`: delete from `blocked_genres`
- When blocking: update today's songs with matching genre to `status = 'blacklisted'`
- Returns current blocked genres list

---

## Block Song from Playlist/Voting

Admins see a "Block" option (in addition to regular users' "Flag" option) on each song card:
- Quick block: immediately blacklists without going to admin page
- Calls `/internal/admin/blacklist/songs/add` with song's `youtube_id` and `title`

---

## Genre List (Phase 1 — Manual)

Pre-populate genre toggles with common genres. Admin can type a custom genre.

Default genre list:
```
Pop, Rock, Hip-Hop, R&B, Electronic, Jazz, Classical,
Country, Metal, Heavy Metal, Death Metal, Reggae, Reggaeton,
K-Pop, J-Pop, Latin, Indie, Alternative, Folk, Blues
```

---

## Web Implementation

### Route: `/admin/blacklist` (`routes/admin/blacklist.tsx`)
- Admin guard in loader
- Two-column layout matching design
- "Block Song" modal: input youtube_id or full URL + optional reason
- Genre toggles: each calls `setGenreBlock(genre, blocked)`
- Unblock button on each song row

---

## Acceptance Criteria

- [ ] Non-admin visiting `/admin/blacklist` redirected to `/`
- [ ] Admin can block a song by YouTube ID or URL
- [ ] Blocked song disappears from today's queue immediately
- [ ] Blocked song rejected at submission (new add attempts)
- [ ] Admin can unblock a song — it reappears in queue
- [ ] Admin can toggle genre blocks on/off
- [ ] Blocked genre songs rejected at submission
- [ ] `pnpm -r typecheck` passes
