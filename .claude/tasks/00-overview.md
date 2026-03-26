# SilentiumFM — Task Index

> All tasks broken down by phase. Each file contains full context for implementation.

## Phase 1 — Core MVP

| File | Task | Depends On |
|---|---|---|
| `01-db-schema.md` | Database schema & migrations | — |
| `02-slack-oauth.md` | Slack OAuth login + session | 01 |
| `03-admin-bootstrap.md` | Admin role system + ADMIN_SLACK_ID seed | 02 |
| `04-add-song.md` | Add song (web UI, oEmbed, 5/day limit) | 01, 02 |
| `05-voting.md` | Voting system (1 vote/song, toggle, no self-vote) | 01, 02, 04 |
| `06-playlist-queue.md` | Playlist queue (vote-sorted, midnight reset UTC+7) | 01, 04, 05 |
| `07-flagging.md` | Song flagging (5 flags = auto-suspend) | 01, 02, 04 |
| `08-blacklist.md` | Blacklist (song blocks + genre toggles, admin only) | 01, 03 |
| `09-admin-pages.md` | Admin pages (/admin/users, /admin/blacklist) | 03, 07, 08 |
| `10-dashboard-ui.md` | Dashboard screen (now playing, up next, stats) | 04, 05, 06 |
| `11-realtime-setup.md` | Socket.IO setup + queue/flag/reset events + client hook | 04, 05, 06, 07 |

## Phase 2 — Gamification

| File | Task | Depends On |
|---|---|---|
| `12-points-system.md` | Points tracking (submit, vote received, song plays) | Phase 1 |
| `13-achievements.md` | Achievements system (7 badge types) | 12 |
| `14-leaderboard.md` | Leaderboard UI (daily/weekly/all-time) | 12, 13 |
| `15-streaks.md` | Streak tracking (consecutive days) | 12 |
| `16-lucky-skip-model.md` | Lucky Skip data model only (no UI) | Phase 1 |
| `17-realtime-leaderboard.md` | Broadcast leaderboard updates via Socket.IO | 11, 12, 14 |

## Phase 3 — Slack Bot

| File | Task | Depends On |
|---|---|---|
| `18-slack-bot-add.md` | /add slash command in #music | Phase 1 |
| `19-slack-bot-notifications.md` | Now Playing + midnight reset + daily summary | Phase 1 |
| `20-realtime-nowplaying.md` | Broadcast now-playing changes via Socket.IO | 11, 19 |

## Phase 4 — Polish

| File | Task | Depends On |
|---|---|---|
| `21-history-archive.md` | Song history browser by date | Phase 1 |
| `22-flagged-review-ui.md` | Admin UI for flagged song review | Phase 1 |
| `23-lucky-skip-ui.md` | Lucky Skip UI (depends on extension) | 16 |
| `24-youtube-data-api.md` | YouTube Data API integration (genre detection) | Phase 1 |
