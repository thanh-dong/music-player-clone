# Task 04 — Add Song

**Phase:** 1 — Core MVP
**Depends on:** 01 (db-schema), 02 (slack-oauth)
**Blocks:** 05 (voting), 06 (playlist-queue), 07 (flagging)

---

## Goal

Allow any authenticated user to submit a YouTube URL. Validate it, fetch metadata via oEmbed, enforce daily limit (5/user/day), check for duplicates and blacklist, then insert into the songs table.

---

## UI: Screen 3 — Add Song (`/add`)

From the design:
- YouTube URL input field with placeholder `Paste YouTube link here...`
- "Add Song" green button
- Song preview card appears after URL is entered (title + thumbnail)
- Counter top-right: `1/5 songs added today`
- Right sidebar: "Recent Additions" list
- Bottom hint: "Add songs via Slack too — use `/add [youtube-url]` in #music"

---

## YouTube oEmbed Fetch

No API key required.

```
GET https://www.youtube.com/oembed?url={encoded_youtube_url}&format=json

Response: {
  title: string,
  author_name: string,
  thumbnail_url: string,
  // ... other fields we don't need
}
```

Extract YouTube video ID from URL patterns:
- `https://www.youtube.com/watch?v=VIDEO_ID`
- `https://youtu.be/VIDEO_ID`
- `https://www.youtube.com/embed/VIDEO_ID`

---

## Validation Rules (server-side)

1. URL must be a valid YouTube URL (regex check)
2. oEmbed fetch must succeed (video is public and exists)
3. User must not have reached 5 songs for today (HCM date)
4. `youtube_id` must not already exist in today's songs (duplicate)
5. `youtube_id` must not be in `blacklisted_songs` table
6. Song genre (if known) must not be in `blocked_genres` table

---

## Server Routes

### Internal API (packages/server/src/routes/internal.ts)

#### `POST /internal/songs/preview`
- Input: `{ youtube_url: string }`
- Fetches oEmbed metadata
- Returns: `{ youtube_id, title, thumbnail_url }` or error
- No DB write — just preview

#### `POST /internal/songs/add`
- Input: `{ youtube_url: string }`
- Runs all validation rules
- On success: inserts into `songs` table with `date = today_hcm()`
- Returns: full song row
- Auth-gated

#### `POST /internal/songs/today-count`
- Input: `{ user_id: string }`
- Returns: `{ count: number, limit: 5 }`

---

## Helper: `todayHCM()`

```typescript
// packages/server/src/lib/time.ts
export function todayHCM(): string {
  // Returns YYYY-MM-DD in Asia/Ho_Chi_Minh timezone
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' })
}
```

---

## Web Implementation

### Route: `/add` (`routes/add.tsx`)
- Loader: fetch today's count for current user
- Server function: `previewSong(url)` → calls `/internal/songs/preview`
- Server function: `addSong(url)` → calls `/internal/songs/add`
- On URL input change (debounced 500ms): call preview, show song card
- On submit: call addSong, update counter, add to recent additions list
- Show error messages inline (duplicate, blacklisted, limit reached, invalid URL)

### Recent Additions sidebar
- Fetches last 10 songs added today (all users), sorted by `created_at` desc
- Server function: `getRecentAdditions()` → `/internal/songs/recent`

---

## New Internal Route

#### `POST /internal/songs/recent`
- Returns last 10 songs added today (across all users)
- Fields: `title`, `thumbnail_url`, `added_by`, `created_at`

---

## Acceptance Criteria

- [ ] Valid YouTube URL fetches preview (title + thumbnail) before submit
- [ ] Invalid URL shows error message
- [ ] Private/unavailable YouTube video shows error
- [ ] 6th song submission returns "Daily limit reached" error
- [ ] Duplicate URL on same day returns "Song already in today's queue" error
- [ ] Blacklisted song returns "This song is blocked" error
- [ ] Counter shows correct remaining count (e.g. `3/5 songs added today`)
- [ ] Recent Additions updates after successful add
- [ ] `pnpm -r typecheck` passes
