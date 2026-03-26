# c3-201: Server Functions

> Part of [C3-2: Web App](../README.md)

## Overview

| Aspect | Value |
|--------|-------|
| **Pattern** | TanStack Start `createServerFn()` |
| **Proxy** | `forwardToServer()` → `POST /internal/*` |
| **Code Location** | `packages/web/src/lib/*.ts` |

Thin server function layer that validates inputs with Zod and proxies all writes to the API server via HTTP POST. Runs on the web server (SSR), never in the browser.

## Component Diagram

```mermaid
flowchart LR
    subgraph c3_201["c3-201: Server Functions"]
        AUTH["auth.ts\n(OAuth, session)"]
        SONGS["songs.ts\n(add, search, preview)"]
        VOTING["voting.ts\n(toggle vote)"]
        PLAYLIST["playlist.ts\n(queue, controls)"]
        FLAGS["flags.ts\n(flag, unflag)"]
        ADMIN["admin.ts\n(users, import)"]
        BLACKLIST["blacklist.ts\n(block songs/genres)"]
        LEADERBOARD["leaderboard.ts\n(rankings)"]
        HISTORY["history.ts\n(past dates)"]
        SKIPS["skips.ts\n(lucky skip)"]
        DEMO["demo.ts\n(start/stop demo)"]
    end

    PROXY["forwardToServer()\n(internal-api.ts)"]
    API["C3-1: API Server\n(:3001)"]

    AUTH --> PROXY
    SONGS --> PROXY
    VOTING --> PROXY
    PLAYLIST --> PROXY
    FLAGS --> PROXY
    ADMIN --> PROXY
    BLACKLIST --> PROXY
    LEADERBOARD --> PROXY
    HISTORY --> PROXY
    SKIPS --> PROXY
    DEMO --> PROXY
    PROXY -->|"POST + X-Internal-Secret"| API
```

## Server Function Pattern

```typescript
export const addSong = createServerFn({ method: "POST" })
  .inputValidator(z.object({ youtube_url: z.string() }))
  .handler(async ({ data }) => {
    return forwardToServer<SongWithVotes>("/songs/add", {
      ...data,
      session_token: await getSessionToken(),
    });
  });
```

All server functions:
1. Validate input with Zod schema
2. Attach session token from cookie
3. POST to `http://localhost:3001/internal/{path}`
4. Include `X-Internal-Secret` header
5. Return typed response

## Server Function Groups

### Auth (`lib/auth.ts`)
| Function | Endpoint | Purpose |
|----------|----------|---------|
| `getAuthUser()` | `/auth/me` | Validate session, return user |
| `initiateSlackOAuth()` | — | Generate OAuth redirect URL |
| `exchangeOAuthCode()` | `/auth/exchange` | Exchange code for session |
| `logoutUser()` | `/auth/logout` | Delete session + clear cookie |
| `devLogin()` | `/auth/dev-login` | Dev-only login bypass |

### Songs (`lib/songs.ts`)
| Function | Endpoint | Purpose |
|----------|----------|---------|
| `previewSong()` | `/songs/preview` | Metadata before submission |
| `addSong()` | `/songs/add` | Submit to queue |
| `searchSongs()` | `/songs/search` | YouTube search |
| `getTodayCount()` | `/songs/today-count` | Daily quota check |
| `getRecentAdditions()` | `/songs/recent` | User's recent submissions |

### Voting (`lib/voting.ts`)
| Function | Endpoint | Purpose |
|----------|----------|---------|
| `toggleVote()` | `/votes/toggle` | Toggle vote on song |
| `fetchSongsToday()` | `/votes/songs-today` | Filtered queue view |
| `fetchMyVotesToday()` | `/votes/my-votes-today` | User vote count |

### Playlist (`lib/playlist.ts`)
| Function | Endpoint | Purpose |
|----------|----------|---------|
| `fetchTodayPlaylist()` | `/playlist/today` | Full ranked queue |
| `fetchNowPlaying()` | `/playlist/now-playing` | Current song |
| `fetchDashboardStats()` | `/dashboard/stats` | Stats cards |
| `playSong()` | `/admin/playlist/play-song` | Admin: play specific |
| `pauseBroadcast()` | `/admin/playlist/pause` | Admin: pause |
| `resumeBroadcast()` | `/admin/playlist/resume` | Admin: resume |
| `stopBroadcast()` | `/admin/playlist/stop` | Admin: stop |
| `seekBroadcast()` | `/admin/playlist/seek` | Admin: seek |
| `markSongPlayed()` | `/playlist/mark-played` | Mark as played |
| `reportUnplayable()` | `/playlist/report-unplayable` | Report error |

### Admin (`lib/admin.ts`)
| Function | Endpoint | Purpose |
|----------|----------|---------|
| `listUsers()` | `/admin/users/list` | User management |
| `setAdmin()` | `/admin/users/set-admin` | Toggle admin |
| `removeSong()` | `/admin/playlist/remove-song` | Remove from queue |
| `importPlaylist()` | `/admin/songs/import-playlist` | Bulk import |
| `fetchFlaggedSongs()` | `/admin/flagged/list` | Suspended songs |
| `resolveFlaggedSong()` | `/admin/flagged/resolve` | Reinstate/remove |
| `bulkResolveFlagged()` | `/admin/flagged/bulk-resolve` | Batch resolve |
| `fetchFlagDetail()` | `/admin/flagged/detail` | Flag reasons |
| `requireAdmin()` | `/auth/me` | Guard function |

### Blacklist (`lib/blacklist.ts`)
| Function | Endpoint | Purpose |
|----------|----------|---------|
| `fetchBlacklistedSongs()` | `/admin/blacklist/songs/list` | List blocked |
| `blockSong()` | `/admin/blacklist/songs/add` | Block video |
| `unblockSong()` | `/admin/blacklist/songs/remove` | Unblock |
| `fetchBlockedGenres()` | `/admin/blacklist/genres/list` | List genres |
| `setGenreBlock()` | `/admin/blacklist/genres/set` | Toggle genre |

## Dependencies

| Depends On | Purpose |
|------------|---------|
| C3-1 API Server | All data operations via HTTP proxy |

| Depended By | Purpose |
|-------------|---------|
| c3-205 UI Components | Mutation callbacks |
| c3-204 Pages | Data fetching via TanStack Query |
