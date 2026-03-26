# Task 10 — Dashboard UI

**Phase:** 1 — Core MVP
**Depends on:** 04 (add-song), 05 (voting), 06 (playlist-queue)
**Blocks:** —

---

## Goal

Build the main Dashboard screen — the home page of the app. Shows now-playing info, up-next queue, and daily stats. This is the first thing users see after login.

---

## UI: Screen 1 — Dashboard (`/`)

From the design:
- **Header:** "Good afternoon! Here's what's playing in the office today." (time-of-day greeting)
- **Top-right:** `Playlist: 8/10 | In: 32:41` (total songs, time until next)
- **Stats row (4 cards):**
  - Songs Today (count of today's active songs)
  - Total Votes (sum of all votes today)
  - Daily Bonus (e.g. `3/5` songs submitted by current user today)
  - Active Users (users who added or voted today)
- **Now Playing panel (left):**
  - Large thumbnail
  - Song title + artist
  - "Added by @user" label
  - Vote button + share button
- **Up Next panel (right):**
  - List of next 5 songs in queue
  - Each row: small thumbnail, title, added-by, vote count
  - "5 songs in queue" header with link to full playlist

---

## Data Needed

| Widget | Source |
|---|---|
| Now Playing | `/internal/playlist/now-playing` (rank #1 song) |
| Up Next | `/internal/playlist/today` (ranks #2–6) |
| Songs Today | count of active songs today |
| Total Votes | sum of votes on today's songs |
| Daily Bonus | current user's submission count today |
| Active Users | distinct users who submitted or voted today |
| Time of day greeting | client-side (morning/afternoon/evening) |

---

## Server Routes

#### `POST /internal/dashboard/stats`
- Returns:
  ```typescript
  {
    songs_today: number,
    total_votes: number,
    user_songs_today: number,    // current user's count
    user_song_limit: 5,
    active_users: number,
    queue_length: number,        // total songs in today's queue
  }
  ```

#### `POST /internal/playlist/now-playing` (from task 06)
- Returns rank #1 song with vote count + added_by info

#### `POST /internal/playlist/today` (from task 06)
- Returns full ranked list; Dashboard uses positions 2–6 for Up Next

---

## Web Implementation

### Route: `/` (`routes/index.tsx`)
- Loader: parallel fetch stats + now-playing + up-next
- Auto-refresh every 30s (TanStack Query `refetchInterval`)
- Greeting: "Good morning" (5–11), "Good afternoon" (12–17), "Good evening" (18+)
- If queue is empty and fallback active: show "Playing yesterday's favorites" banner

### Vote on Dashboard
- Vote button under Now Playing calls `toggleVote(song_id)` (from task 05)
- Optimistic update on vote count

### Up Next list
- Clicking a song in Up Next opens its vote card or navigates to `/voting`

---

## Acceptance Criteria

- [ ] Dashboard shows correct now-playing song (rank #1)
- [ ] Up Next shows songs ranked #2–6
- [ ] Stats cards show accurate counts
- [ ] Daily Bonus shows `{user_count}/5` correctly
- [ ] Greeting changes based on time of day
- [ ] Dashboard auto-refreshes every 30s
- [ ] Empty queue shows fallback banner
- [ ] Vote button on Now Playing works correctly
- [ ] `pnpm -r typecheck` passes
