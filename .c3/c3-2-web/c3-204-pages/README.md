# c3-204: Pages

> Part of [C3-2: Web App](../README.md)

## Overview

| Aspect | Value |
|--------|-------|
| **Routing** | TanStack Router (file-based) |
| **Code Location** | `packages/web/src/routes/` |
| **Route Tree** | Auto-generated `routeTree.gen.ts` (DO NOT EDIT) |

All route pages organized by TanStack Router file conventions. Protected routes live under `_app/` (requires authentication).

## Route Tree

```mermaid
flowchart TB
    ROOT["__root.tsx\n(QueryClient, fonts)"]

    ROOT --> LOGIN["login.tsx\n(/login)"]
    ROOT --> AUTH_SLACK["auth/slack.tsx\n(/auth/slack)"]
    ROOT --> AUTH_CB["auth/callback.tsx\n(/auth/callback)"]
    ROOT --> AUTH_DEV["auth/dev-login.tsx\n(/auth/dev-login)"]

    ROOT --> APP["_app.tsx\n(Protected shell)"]
    APP --> DASH["index.tsx\n(/ Dashboard)"]
    APP --> LEADER["leaderboard.tsx\n(/leaderboard)"]
    APP --> HISTORY["history.tsx\n(/history)"]
    APP --> DEVTOOL["devtool.tsx\n(/devtool)"]
    APP --> ADMIN_INDEX["admin/index.tsx\n(/admin)"]
    APP --> ADMIN_USERS["admin/users.tsx\n(/admin/users)"]
    APP --> ADMIN_BL["admin/blacklist.tsx\n(/admin/blacklist)"]
    APP --> ADMIN_FLAG["admin/flagged.tsx\n(/admin/flagged)"]
    APP --> ADMIN_EXT["admin/extension.tsx\n(/admin/extension)"]
```

## Page Descriptions

### Public Routes

| Route | Page | Purpose |
|-------|------|---------|
| `/login` | Login | Slack OAuth login with branding |
| `/auth/slack` | OAuth Redirect | Redirect to Slack OAuth |
| `/auth/callback` | OAuth Callback | Exchange code → session cookie |
| `/auth/dev-login` | Dev Login | Dev-only bypass (no Slack) |

### Protected App Shell (`_app.tsx`)

The app shell provides:
- **Sidebar** navigation
- **NowPlayingBar** (fixed bottom)
- **Auth guard** (redirect to `/login` if no session)
- **Demo banner** (when in demo mode)
- **Offline indicator** (when Socket.IO disconnected)
- **Admin broadcast controls** (lazy-loaded for admins)
- **Guided demo overlay** (lazy-loaded in demo mode)

### App Pages

| Route | Page | Key Components | Data Sources |
|-------|------|----------------|-------------|
| `/` | Dashboard | PageWrapper, AddSongSection, PlaylistQueueSection | `fetchDashboardStats`, `fetchTodayPlaylist`, `getTodayCount` |
| `/leaderboard` | Leaderboard | LeaderboardHeader, RankPanel, AchievementPanel | `fetchLeaderboardRankings`, `fetchLeaderboardAchievements` |
| `/history` | History | Date list, song snapshots | `fetchHistoryDates`, `fetchHistorySnapshot` |
| `/devtool` | DevTool | Demo mode controls | `startDemo`, `stopDemo` |

### Admin Pages

| Route | Page | Purpose |
|-------|------|---------|
| `/admin` | Admin Dashboard | Admin overview |
| `/admin/users` | User Management | Toggle admin privileges |
| `/admin/blacklist` | Blacklist | Block songs and genres |
| `/admin/flagged` | Flagged Songs | Review and resolve suspended songs |
| `/admin/extension` | Extension | Browser extension setup guide |

All admin routes are protected by `requireAdmin()` server function guard.

## Dashboard Layout

```
┌──────────────────────────────────────────┐
│ PageWrapper                              │
│  ┌─ Weather Badge (☀️ 32°C)     ─────┐  │
│  └─ Jamming Badge (🎧 3 Jamming) ────┘  │
├──────────────────────────────────────────┤
│ AddSongSection (URL input + search)      │
├──────────────────────────────────────────┤
│ PlaylistQueueSection (ranked queue)      │
│  ┌─ Now Playing (pinned, green)         │
│  ├─ #1 Song  [vote] [flag]             │
│  ├─ #2 Song  [vote] [flag]             │
│  └─ ...                                 │
├──────────────────────────────────────────┤
│ NowPlayingBar (fixed bottom)             │
└──────────────────────────────────────────┘
```

## Dependencies

| Depends On | Purpose |
|------------|---------|
| c3-202 Audio Player | NowPlayingBar in app shell |
| c3-203 Real-Time State | Socket.IO events, offline detection |
| c3-205 UI Components | All page content components |

| Depended By | Purpose |
|-------------|---------|
| c3-206 Demo Mode | Tour targets on page elements |
