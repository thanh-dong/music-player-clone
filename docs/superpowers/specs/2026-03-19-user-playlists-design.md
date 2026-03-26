# User Playlists — Design Spec

**Date:** 2026-03-19
**Branch:** feat/playlist
**Status:** Approved

---

## Overview

Every logged-in user (admin and non-admin) gets their own private playlists — personal saved song collections separate from the shared daily queue. Users can create, rename, and delete playlists; add and remove songs; import a public YouTube playlist URL; add any playlist song to today's queue; and choose a song's thumbnail as the playlist cover image.

---

## Requirements

### Playlist Management
- Create a playlist (name required, max length enforced via `PLAYLIST_NAME_MAX_LENGTH = 100` constant in shared)
- Rename a playlist
- Delete a playlist (removes all songs)
- Choose a song from the playlist as its cover image (song thumbnail becomes playlist art)
- No reordering — songs sorted by date added (ascending)
- No limit on number of playlists per user

### Song Management
- Add a song to a playlist by YouTube URL
  - Fetches metadata (title, thumbnail) from YouTube via `fetchVideoMetadata`
  - Strips `&radio=...`, `&list=...`, and other non-`v` params from URL — treats as single song import
  - Only public YouTube content supported
  - Duplicate songs within a playlist are rejected (unique constraint → 409)
- Remove a song from a playlist
  - If the removed song is the playlist cover (`cover_song_youtube_id`), set that field to NULL
- Import a public YouTube playlist URL — bulk-adds all videos as playlist songs
  - Uses existing `fetchPlaylistVideoIds` to get video IDs (max 200)
  - For each video ID, calls `fetchVideoMetadata` to get title + thumbnail (same as single add)
  - Large playlists are processed sequentially; client should show a progress/loading state
  - Videos that fail metadata fetch are skipped and counted as `skipped_failed_count`
  - Returns `{ imported, skipped_failed, skipped_duplicate }` summary

### Queue Integration
- From the queue action menu: "Save to playlist" — adds the queued song to a user-chosen playlist
- From a playlist detail page: "Add to queue" — submits that song to today's queue via `addSongCore`
  - Behaves identically to a normal manual submission: awards points, triggers achievement checks, generates LLM MC introduction (fire-and-forget), broadcasts `song:added` and `queue:updated`
  - Non-admin users: respects existing daily song limit
  - Admin users: same limit rules apply (no bypass)

### Access
- Playlists are private — each user sees only their own
- No sharing, no public playlists
- Demo sessions: Playlists sidebar entry hidden

---

## Database (V19 Migration)

Two new tables:

```sql
CREATE TABLE user_playlists (
  id                    INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id               TEXT    NOT NULL REFERENCES users(slack_id),
  name                  TEXT    NOT NULL,
  cover_song_youtube_id TEXT,
  created_at            TEXT    NOT NULL DEFAULT (datetime('now')),
  updated_at            TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE user_playlist_songs (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  playlist_id   INTEGER NOT NULL REFERENCES user_playlists(id) ON DELETE CASCADE,
  youtube_id    TEXT    NOT NULL,
  youtube_url   TEXT    NOT NULL,
  title         TEXT    NOT NULL,
  thumbnail_url TEXT,
  added_at      TEXT    NOT NULL DEFAULT (datetime('now')),
  UNIQUE(playlist_id, youtube_id)
);
```

**Design decisions:**
- `user_playlist_songs` is denormalized — stores its own title/thumbnail rather than referencing the date-bound `songs` table. Songs persist in playlists regardless of whether they appear in today's queue.
- `ON DELETE CASCADE` — deleting a playlist automatically removes all its songs.
- `UNIQUE(playlist_id, youtube_id)` — prevents duplicate songs per playlist.
- `cover_song_youtube_id` is validated at the application layer (must be a youtube_id present in the playlist), not via a foreign key constraint.
- **`updated_at` is NOT auto-updated by SQLite.** Every write route that modifies a playlist (rename, set cover) must explicitly include `updated_at = datetime('now')` in its UPDATE statement.
- When a song is removed from a playlist, the handler must check if `cover_song_youtube_id` equals the removed `youtube_id` and if so, set it to NULL in the same transaction.

---

## Shared Constants

Add to `packages/shared/src/constants.ts`:

```typescript
export const PLAYLIST_NAME_MAX_LENGTH = 100;
```

---

## Server Routes

New Hono sub-app: `packages/server/src/routes/internal/user-playlists.ts`

**Mount path:** `app.route("/user-playlists", userPlaylistRoutes)` — distinct from the existing `/playlist` sub-app (which manages the admin daily queue).

All routes use `POST` (consistent with `forwardToServer()` POST-only architecture). Path parameters are passed in the request body instead of URL segments. All routes require authenticated session via the existing auth middleware — `session_id` must be present in the request body.

All responses follow `{ success, error?, data? }` envelope.

**Authorization:** When a playlist is not found OR belongs to a different user, respond with **404** (do not confirm existence of other users' resources with 403).

### Playlist CRUD

| Route | Body | Description |
|-------|------|-------------|
| `POST /user-playlists/list` | `{ session_id }` | List user's playlists (with song count + cover thumbnail URL) |
| `POST /user-playlists/create` | `{ session_id, name }` | Create playlist |
| `POST /user-playlists/rename` | `{ session_id, playlist_id, name }` | Rename playlist (updates `updated_at`) |
| `POST /user-playlists/set-cover` | `{ session_id, playlist_id, youtube_id }` | Set cover song (validates youtube_id is in playlist; updates `updated_at`) |
| `POST /user-playlists/delete` | `{ session_id, playlist_id }` | Delete playlist + all songs (cascade) |

### Song Management

| Route | Body | Description |
|-------|------|-------------|
| `POST /user-playlists/songs/list` | `{ session_id, playlist_id }` | List songs (ordered by `added_at ASC`) |
| `POST /user-playlists/songs/add` | `{ session_id, playlist_id, youtube_url }` | Add song (strips `&radio`/`&list` params, fetches metadata, rejects duplicate with 409) |
| `POST /user-playlists/songs/remove` | `{ session_id, playlist_id, youtube_id }` | Remove song; nulls cover if it matches |
| `POST /user-playlists/songs/queue` | `{ session_id, playlist_id, youtube_id }` | Submit song to today's queue via `addSongCore` |
| `POST /user-playlists/import` | `{ session_id, playlist_id, playlist_url }` | Bulk-import from public YouTube playlist URL |

---

## Frontend

### New Routes
- `packages/web/src/routes/_app/playlists.tsx` — Playlist list page
  - Card grid: cover thumbnail (or placeholder), playlist name, song count
  - Actions: "New playlist" button, rename (inline), delete (with confirmation modal)
- `packages/web/src/routes/_app/playlists.$playlistId.tsx` — Playlist detail page
  - Playlist name (inline editable), cover song selector, song list
  - Per-song actions: "Add to queue", "Remove from playlist"
  - Top actions: "Import YouTube playlist" (URL input field + submit)
  - Back link to `/playlists`

### Sidebar
New "Playlists" entry in `Sidebar.tsx`, visible to all authenticated non-demo users.

### Queue Action Menu Enhancement
`PlaylistQueueSection.tsx` song action menu gets a new "Save to playlist" option.
Opens a small popover listing the user's playlists to pick from, with a "New playlist" shortcut.

### Server Functions
New file: `packages/web/src/lib/user-playlists.ts` (distinct from existing `playlist.ts` which is for the admin queue).

Every function reads `getCookie("session_id")` and injects it into the forwarded body — required by the auth middleware.

```
getPlaylists()                                → POST /user-playlists/list
createPlaylist(name)                          → POST /user-playlists/create
renamePlaylist(playlistId, name)              → POST /user-playlists/rename
deletePlaylist(playlistId)                    → POST /user-playlists/delete
setPlaylistCover(playlistId, youtubeId)       → POST /user-playlists/set-cover
getPlaylistSongs(playlistId)                  → POST /user-playlists/songs/list
addSongToPlaylist(playlistId, youtubeUrl)     → POST /user-playlists/songs/add
removeSongFromPlaylist(playlistId, youtubeId) → POST /user-playlists/songs/remove
addPlaylistSongToQueue(playlistId, youtubeId) → POST /user-playlists/songs/queue
importYouTubePlaylist(playlistId, playlistUrl)→ POST /user-playlists/import
```

### `&radio` and URL Param Handling
Handled server-side in `POST /user-playlists/songs/add` before metadata fetch. Extract only the `v` query param from the YouTube URL and discard everything else (`&radio`, `&list`, `&index`, etc.). Construct a clean `https://www.youtube.com/watch?v={id}` URL to store.

---

## Shared Types

New types added to `packages/shared/src/types.ts`:

```typescript
export interface UserPlaylist {
  id: number;
  user_id: string;
  name: string;
  cover_song_youtube_id: string | null;
  cover_thumbnail_url: string | null; // resolved from playlist songs, not a stored column
  song_count: number;
  created_at: string;
  updated_at: string;
}

export interface UserPlaylistSong {
  id: number;
  playlist_id: number;
  youtube_id: string;
  youtube_url: string;
  title: string;
  thumbnail_url: string | null;
  added_at: string;
}

export interface PlaylistImportSummary {
  total_candidates: number;       // all items in the YouTube playlist (including unavailable)
  imported_count: number;
  skipped_unavailable_count: number; // deleted/private videos filtered by fetchPlaylistVideoIds
  skipped_duplicate_count: number;
  skipped_failed_count: number;   // videos that passed availability check but failed metadata fetch
}
```

---

## Out of Scope
- Playlist sharing between users
- Reordering songs within a playlist
- Admin visibility into other users' playlists
- Demo mode playlist support
- Song limit bypass for any user when adding to queue
