# C3-0: System Context

## Overview

SilentiumFM is a team music voting and queue management web app used within an organization. Team members submit YouTube songs, vote to rank the queue, and the top-voted song plays via server-side audio streaming. The system integrates with Slack for authentication and notifications, and YouTube for song metadata and audio extraction.

## Context Diagram

```mermaid
flowchart TB
    subgraph Actors["External Actors"]
        MEMBER["Team Member\n(submits songs, votes)"]
        ADMIN["Admin\n(manages queue, broadcast)"]
        SLACK_USER["Slack User\n(submits via slash command)"]
    end

    subgraph External["External Systems"]
        YOUTUBE_API["YouTube Data API\n(metadata, search, embeddability)"]
        YOUTUBE_CDN["YouTube CDN\n(audio stream source)"]
        SLACK_API["Slack Platform\n(OAuth, bot API, slash commands)"]
    end

    SILENTIUM["SilentiumFM\n(Music voting & streaming)"]

    MEMBER -->|"Browse, submit, vote\n(HTTPS :3000)"| SILENTIUM
    ADMIN -->|"Admin controls, broadcast\n(HTTPS :3000)"| SILENTIUM
    SLACK_USER -->|"/add [youtube-url]\n(Slack slash command)"| SLACK_API
    SLACK_API -->|"POST /slack/commands/add"| SILENTIUM
    SILENTIUM -->|"OAuth, bot messages\n(Slack API)"| SLACK_API
    SILENTIUM -->|"Video metadata, search\n(YouTube Data API v3)"| YOUTUBE_API
    SILENTIUM -->|"Audio extraction\n(yt-dlp → FFmpeg)"| YOUTUBE_CDN
```

## Actors

### Team Member
- Authenticates via Slack OAuth
- Submits YouTube songs to the daily queue (up to 5/day)
- Votes on songs to influence play order
- Flags inappropriate songs
- Uses weekly lucky skip
- Views leaderboard and achievements
- Listens to audio stream via browser

### Admin
- All team member capabilities
- Controls audio broadcast (play, pause, seek, stop)
- Manages song blacklist and genre blocks
- Reviews flagged/suspended songs
- Manages user admin privileges
- Imports YouTube playlists
- Removes songs from queue

### Slack User
- Submits songs via `/add [youtube-url]` slash command without opening the web app
- Receives notifications in #music channel (now playing, daily reset)

## External Systems

### YouTube Data API v3

| Aspect | Detail |
|--------|--------|
| Purpose | Video metadata (title, duration, tags, embeddability), search, playlist import |
| Protocol | HTTPS REST API |
| Auth | API key (`YOUTUBE_API_KEY`), optional |
| Fallback | oEmbed API (title + thumbnail only, no API key needed) |
| Rate Limit | YouTube quota (10,000 units/day default) |

### YouTube CDN

| Aspect | Detail |
|--------|--------|
| Purpose | Audio source for streaming pipeline |
| Protocol | HTTPS (direct CDN URL extracted by yt-dlp) |
| Format | Opus (preferred) → MP4 audio → any audio codec |
| Tools | yt-dlp (URL extraction), FFmpeg (transcode to Ogg Opus) |

### Slack Platform

| Aspect | Detail |
|--------|--------|
| Purpose | User authentication (OAuth 2.0), bot notifications, slash commands |
| Protocol | HTTPS REST API, slash command webhooks |
| Auth | OAuth client credentials + bot token |
| Events | `/add` slash command → song submission |
| Notifications | Now-playing announcements, daily reset summary |
| Security | HMAC-SHA256 signature verification on incoming requests |

## System Boundaries

```mermaid
flowchart LR
    subgraph Inside["Inside SilentiumFM"]
        WEB["Web App\n(TanStack Start :3000)"]
        SERVER["API Server\n(Hono + Bun :3001)"]
        DB[(SQLite)]
        WEB -->|"POST /internal/*\n(localhost only)"| SERVER
        SERVER --> DB
    end

    subgraph Outside["Outside"]
        BROWSER["Browser"]
        YT["YouTube"]
        SL["Slack"]
    end

    BROWSER -->|"HTTPS"| WEB
    SERVER -->|"yt-dlp + API"| YT
    SERVER <-->|"OAuth + Bot"| SL
    WEB -->|"Ogg Opus stream"| BROWSER
```

## Communication Overview

| From | To | Protocol | Purpose |
|------|----|----------|---------|
| Browser | Web App | HTTPS | Page loads, server functions |
| Browser | API Server | HTTP GET | Audio stream (`/audio/stream`) |
| Browser | API Server | WebSocket | Socket.IO real-time events |
| Web App | API Server | HTTP POST | Internal API (`/internal/*`, localhost only) |
| API Server | YouTube API | HTTPS | Metadata, search |
| API Server | YouTube CDN | HTTPS | Audio source (via yt-dlp) |
| API Server | Slack API | HTTPS | OAuth, bot messages |
| Slack | API Server | HTTPS | Slash command webhooks |

## Quality Requirements

| Requirement | Target |
|------------|--------|
| Audio Latency | < 500ms prebuffer before playback |
| Audio Quality | Ogg Opus, 48kHz stereo, 160kbps |
| Real-Time | Socket.IO events, 60s TanStack Query fallback |
| Auth | Slack OAuth 2.0, 8-hour sessions |
| Timezone | All dates in Asia/Ho_Chi_Minh (UTC+7) |
| Demo Mode | Isolated in-memory DB, guided tours |

## See Also

- [C3-1: API Server](../c3-1-server/README.md)
- [C3-2: Web App](../c3-2-web/README.md)
