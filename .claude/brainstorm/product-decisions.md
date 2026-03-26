# SilentiumFM — Product Decisions

> Locked decisions from the product brainstorm session.
> Date: 2026-02-26

---

## Product Overview

SilentiumFM is a collaborative office music player where Silentium employees vote on what plays. Songs are YouTube links. Play order is determined by votes. The system resets daily at midnight Ho Chi Minh City time.

---

## Authentication

- **Provider:** Slack OAuth ("Sign in with Slack")
- **Access:** All Silentium employees — being authenticated via Slack is enough for full access
- **Session:** httpOnly cookie, 8-hour expiry, auto-renews on activity
- **First admin:** Bootstrapped via `ADMIN_SLACK_ID` env var — this user is always admin and cannot be demoted

---

## Songs

- **Source:** YouTube URL only (web UI or Slack bot)
- **Metadata:** YouTube oEmbed (no API key needed) — fetches title + thumbnail
- **YouTube Data API:** Deferred to Phase 4 (genre detection, richer metadata)
- **Daily limit:** 5 songs per user per day
- **Limit reset:** Midnight `Asia/Ho_Chi_Minh` (UTC+7)
- **Duplicate detection:** Same YouTube URL already in today's queue = rejected
- **Blacklist check:** Blacklisted song or blocked genre = rejected on submit

---

## Voting

- **Model:** 1 vote per user per song (toggleable — vote again to unvote)
- **Cap:** Unlimited songs can be voted on (no daily cap)
- **Self-vote:** Prohibited
- **Play order:** Strictly vote-ranked descending; tie-break = earliest added time

---

## Playlist

- **Reset:** Daily at midnight `Asia/Ho_Chi_Minh`
- **On reset:** Archive current queue to history table, clear active queue
- **Empty queue fallback:** Shuffle yesterday's top 10 songs
- **Play order:** Vote-ranked (highest votes plays first)

---

## Flagging

- **Who can flag:** Any logged-in user
- **Self-flag:** Prohibited (can't flag your own song)
- **Auto-suspend threshold:** 5 flags → song removed from queue, status = suspended, pending admin review
- **Admin action:** Approve removal (permanent blacklist) or reinstate

---

## Blacklist (Admin Only)

- **Song blocks:** Individual songs blocked permanently until admin removes
- **Genre blocks:** Toggle on/off per genre; genre derived from oEmbed metadata (manual tagging for Phase 1)
- **Immediate effect:** Already-queued songs matching a new block are removed immediately
- **Access:** Admin-only (`/admin/blacklist`)

---

## Admin System

- **Gate:** `is_admin` middleware on all `/admin/*` routes
- **Pages:**
  - `/admin/users` — list all users, toggle admin role on/off
  - `/admin/blacklist` — song blocks, genre toggles, flagged song review
- **Super admin:** `ADMIN_SLACK_ID` env var user — always elevated, cannot be demoted via UI

---

## Gamification

- **Points:**
  - Submit a song: +5 pts
  - Someone votes for your song: +2 pts per vote received
  - Your song plays: +10 pts

- **Achievements:**
  | Badge | Condition |
  |---|---|
  | DJ of the Week | Most points in the week |
  | Crowd Pleaser | Most votes received in a day |
  | Early Bird | First song submitted today |
  | Genre Master | 5+ different genres submitted |
  | Streak Keeper | Submitted songs 5 days in a row |
  | Hot Streak | 3+ of your songs played back-to-back |
  | Comeback Kid | Your song climbed from bottom 50% to #1 |

- **Leaderboard:** Daily / This Week / All Time tabs

- **Streaks:** Consecutive days submitting at least one song

- **Lucky Skip:**
  - 1 skip per user per week
  - Marks current song as skipped, advances queue
  - **Data model built in Phase 2, UI deferred to Phase 4** (depends on extension)

---

## Slack Bot

- **Channel:** Dedicated `#music` channel only
- **Commands:**
  - `/add [youtube-url]` — add song to today's playlist
- **Auto-notifications:**
  - Now Playing: `"Now Playing: {title} added by @{user}"`
  - Midnight reset: `"Queue reset! Add your songs for today 🎵"`
  - Daily summary (at reset): `"Today's top song: {title} with {n} votes"`

---

## Database Tables (Canonical)

| Table               | Key Columns                                                                                                                                                        |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `users`             | `slack_id`, `display_name`, `avatar_url`, `email`, `is_admin`, `points`, `streak_days`, `last_active_date`                                                         |
| `songs`             | `id`, `youtube_url`, `youtube_id`, `title`, `thumbnail_url`, `added_by` (user slack_id), `date` (YYYY-MM-DD HCM), `status` (active/suspended/blacklisted), `genre` |
| `votes`             | `song_id`, `user_id` — unique constraint                                                                                                                           |
| `flags`             | `song_id`, `user_id`, `reason`, `created_at` — unique constraint                                                                                                   |
| `skips`             | `song_id`, `user_id`, `week` (ISO week), `created_at`                                                                                                              |
| `achievements`      | `user_id`, `type`, `earned_at`                                                                                                                                     |
| `history`           | `date`, `songs` (JSON snapshot of ranked playlist)                                                                                                                 |
| `sessions`          | `id`, `user_id`, `expires_at`                                                                                                                                      |
| `blacklisted_songs` | `youtube_id`, `title`, `blocked_by`, `blocked_at`, `reason`                                                                                                        |
| `blocked_genres`    | `genre`, `blocked_by`, `blocked_at`                                                                                                                                |

---

## Realtime Updates (Socket.IO)

- **Transport:** Socket.IO attached to the existing Hono + Bun server (`@music-player/server`, port 3001)
- **Client connection:** Direct to port 3001 via `VITE_SOCKET_SERVER_URL` env var (no proxy)
- **Namespace:** Single global namespace — no rooms, all events broadcast to all connected clients
- **Event constants + payload types:** Defined in `@music-player/shared` as `SocketEvent` and `SocketEventMap`

### Event Catalog

| Event | Payload | Trigger |
|---|---|---|
| `queue:updated` | Full ranked song list for today | Vote cast/removed, song added, song removed, status change |
| `song:added` | Single song object | New song submitted to queue |
| `song:removed` | `{ songId, reason }` | Flagged/suspended/blacklisted |
| `nowplaying:changed` | Song object or `null` | Track advances |
| `leaderboard:updated` | Top 20 users with points | Points awarded to any user |
| `queue:reset` | `{ date }` | Midnight reset completes |

### Client Behaviour

- `useRealtimeQueue` hook pushes incoming events into TanStack Query cache via `setQueryData`
- Queue and leaderboard queries use `staleTime: Infinity` — Socket.IO is the sole updater, no polling competes
- `socket.on("disconnect")` shows an offline banner and disables action buttons
- `socket.on("connect")` clears the banner and triggers a one-time refetch to resync

### Phase Placement

- **Phase 1:** Socket.IO setup, `queue:updated`, `song:added`, `song:removed`, `queue:reset`, client hook + offline banner, shared types
- **Phase 2:** `leaderboard:updated` (when points system is built)
- **Phase 3:** `nowplaying:changed` (when Slack "Now Playing" notification is built — same trigger)

---

## Build Phases

### Phase 1 — Core MVP

- Slack OAuth login
- Add song via web UI (YouTube oEmbed, 5/day limit)
- Voting (1 vote/song, unlimited, toggleable, no self-vote)
- Playlist queue (vote-sorted, midnight reset UTC+7)
- Blacklist (admin-only: song blocks + genre toggles)
- Admin page: `/admin/users` and `/admin/blacklist`
- First admin via `ADMIN_SLACK_ID` env var
- Song flagging (5 flags = auto-suspend)
- **Realtime:** Socket.IO setup, queue events, client hook + offline banner

### Phase 2 — Gamification

- Points system (submit, vote received, song plays)
- Achievements (7 types)
- Leaderboard (daily/weekly/all-time)
- Streaks
- Lucky Skip data model (no UI yet)
- **Realtime:** `leaderboard:updated` event

### Phase 3 — Slack Bot

- `/add` slash command in `#music`
- Now Playing notifications
- Midnight reset announcement
- Daily summary message
- **Realtime:** `nowplaying:changed` event

### Phase 4 — Polish & Extension Prep

- Song history / archive browser
- Admin flagged song review UI
- Lucky Skip UI
- YouTube Data API integration (genre detection)
- Browser extension (deferred from original scope)
