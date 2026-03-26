# C3-1: API Server (Container)

> Part of the [C3 Architecture](../README.md) based on the [C4 Model](https://c4model.com/)

## What is a Container? (C4 Definition)

A **Container** is a separately runnable/deployable unit that executes code or stores data. In C4 terminology, this is NOT a Docker container — it is a runtime application boundary.

> **Note:** `@music-player/shared` is a compile-time dependency (pure TypeScript types and constants), not a container.

## Overview

| Aspect | Value |
|--------|-------|
| **Package** | `@music-player/server` |
| **Runtime** | Bun >= 1.1 |
| **Framework** | Hono |
| **Port** | 3001 |
| **Database** | SQLite (bun:sqlite, WAL mode) |
| **Real-Time** | Socket.IO |
| **Audio** | yt-dlp + FFmpeg → Ogg Opus |
| **Role** | Sole writer to database, API server, audio streamer |

## Container Diagram

```mermaid
flowchart TB
    WEB["C3-2: Web App\n(:3000)"]
    SLACK["Slack Platform"]
    YOUTUBE["YouTube"]
    BROWSER["Browser"]

    subgraph C3_1["C3-1: API Server (:3001)"]
        c3_101["c3-101\nHTTP API"]
        c3_102["c3-102\nDatabase"]
        c3_103["c3-103\nReal-Time"]
        c3_104["c3-104\nAudio Pipeline"]
        c3_105["c3-105\nAuth & Sessions"]
        c3_106["c3-106\nGamification"]
        c3_107["c3-107\nQueue Engine"]
        c3_108["c3-108\nSlack Integration"]
        c3_109["c3-109\nListener Tracking"]
    end

    WEB -->|"POST /internal/*"| c3_101
    SLACK -->|"POST /slack/*"| c3_108
    c3_101 --> c3_105
    c3_101 --> c3_102
    c3_101 --> c3_107
    c3_101 --> c3_106
    c3_101 --> c3_104
    c3_103 -->|"WebSocket"| WEB
    c3_103 -->|"WebSocket"| BROWSER
    c3_104 -->|"yt-dlp"| YOUTUBE
    c3_104 -->|"GET /audio/stream"| BROWSER
    c3_107 --> c3_102
    c3_107 --> c3_104
    c3_107 --> c3_106
    c3_108 --> c3_107
    c3_108 -->|"Bot API"| SLACK
    c3_109 --> c3_103
```

## Components

| ID | Component | Responsibility | Code Location |
|----|-----------|----------------|---------------|
| [c3-101](./c3-101-http-api/README.md) | HTTP API | Hono routes, Zod validation, response envelope | `src/routes/` |
| [c3-102](./c3-102-database/README.md) | Database | SQLite, migrations, demo DB proxy | `src/lib/db.ts`, `db-schema.ts` |
| [c3-103](./c3-103-realtime/README.md) | Real-Time | Socket.IO server, event broadcasting | `src/lib/io.ts`, `broadcast.ts` |
| [c3-104](./c3-104-audio-pipeline/README.md) | Audio Pipeline | Stream session, FFmpeg, yt-dlp, client registry | `src/lib/stream-session.ts`, `ffmpeg-pipeline.ts`, `yt-dlp.ts`, `audio-clients.ts` |
| [c3-105](./c3-105-auth/README.md) | Auth & Sessions | Session middleware, admin guard, demo routing | `src/lib/middleware.ts`, `config.ts` |
| [c3-106](./c3-106-gamification/README.md) | Gamification | Points, achievements, streaks | `src/lib/points.ts`, `achievements.ts` |
| [c3-107](./c3-107-queue-engine/README.md) | Queue Engine | Song add, now-playing, auto-advance, daily reset | `src/lib/add-song.ts`, `now-playing.ts`, `audio-advance.ts`, `reset-scheduler.ts` |
| [c3-108](./c3-108-slack-integration/README.md) | Slack Integration | Slash commands, notifications, signature verify | `src/lib/slack-*.ts`, `src/routes/slack.ts` |
| [c3-109](./c3-109-listener-tracking/README.md) | Listener Tracking | In-memory listener dedup, debounced broadcast | `src/lib/listener-tracking.ts` |

## Technology Stack

| Technology | Purpose |
|-----------|---------|
| Bun | Runtime (HTTP server, SQLite, subprocess) |
| Hono | HTTP framework (routing, middleware, context) |
| Socket.IO | WebSocket server (real-time events) |
| bun:sqlite | SQLite database driver (WAL mode) |
| yt-dlp | YouTube audio URL extraction |
| FFmpeg | Audio transcoding (→ Ogg Opus) |
| Zod | Request validation |
| date-fns | Date/time utilities |

## Directory Structure

```
packages/server/src/
├── index.ts                 Entry point (Hono + Socket.IO setup)
├── routes/
│   ├── internal.ts          45+ internal POST endpoints
│   ├── audio.ts             GET /audio/stream (chunked Ogg Opus)
│   ├── slack.ts             Slack slash command handler
│   └── demo.ts              Demo mode start/stop
└── lib/
    ├── config.ts            Environment configuration
    ├── db.ts                SQLite + AsyncLocalStorage proxy
    ├── db-schema.ts         7 migration versions, 13 tables
    ├── middleware.ts         Auth + admin middleware
    ├── io.ts                Socket.IO server instance
    ├── broadcast.ts         Event broadcasting (18 event types)
    ├── stream-session.ts    Audio playback lifecycle
    ├── ffmpeg-pipeline.ts   FFmpeg process management
    ├── yt-dlp.ts            Audio URL extraction
    ├── audio-clients.ts     HTTP stream client registry
    ├── audio-advance.ts     Auto-advance on song finish
    ├── now-playing.ts       Next-song trigger logic
    ├── add-song.ts          Song submission pipeline
    ├── points.ts            Points transaction system
    ├── achievements.ts      Achievement checking (7 types)
    ├── reset-scheduler.ts   Daily reset + streak updates
    ├── youtube.ts           YouTube Data API client
    ├── slack-notify.ts      Slack bot notifications
    ├── slack-verify.ts      Slack signature verification
    ├── listener-tracking.ts In-memory listener store + debounced broadcast
    ├── demo-db.ts           Demo database lifecycle
    ├── demo-seed-data.ts    Demo data fixtures
    └── time.ts              HCM timezone helpers
```

## Request Flow

```mermaid
sequenceDiagram
    participant Browser
    participant Web as C3-2: Web App
    participant API as C3-1: API Server
    participant DB as SQLite

    Browser->>Web: User action (vote, add song)
    Web->>Web: createServerFn() validates input
    Web->>API: POST /internal/votes/toggle
    Note over Web,API: X-Internal-Secret header
    API->>API: authMiddleware (session check)
    API->>DB: Parameterized query
    DB-->>API: Result
    API->>API: broadcastQueueUpdated()
    API-->>Web: { success: true, data: ... }
    Web-->>Browser: Updated UI
    API-->>Browser: Socket.IO: queue:updated
```

## See Also

- [C3-0: System Context](../c3-0-context/README.md)
- [C3-2: Web App](../c3-2-web/README.md)
- [Components Overview](./COMPONENTS.md)
