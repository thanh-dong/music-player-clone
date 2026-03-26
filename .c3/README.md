# SilentiumFM - C3 Architecture Documentation

> Based on the [C4 Model](https://c4model.com/) by Simon Brown

## What is C3?

C3 (Context-Container-Component) is a subset of the C4 model that documents software architecture at three levels of abstraction. The fourth level (Code) is handled directly in the codebase.

| Level | C4 Name | Description | In This Project |
|-------|---------|-------------|-----------------|
| **C3-0** | System Context | Users, external systems, boundaries | SilentiumFM system |
| **C3-1** | Container | Separately deployable applications | API Server, Web App |
| **C3-1XX** | Component | Grouped functionality within a container | Server modules (101-109) |
| **C3-2XX** | Component | Grouped functionality within a container | Web modules (201-206) |

## System Overview

SilentiumFM is a team music voting and queue management web app. Members submit YouTube songs, vote on the queue, and top-voted songs play via server-side audio streaming (yt-dlp + FFmpeg → Ogg Opus). Includes gamification (points, achievements, streaks, leaderboard), admin broadcast controls, demo mode with guided tours, Slack integration, and real-time updates.

**Monorepo:** pnpm workspaces with three scoped packages — `@music-player/web`, `@music-player/server`, and `@music-player/shared`.

## Container Diagram

```mermaid
flowchart TB
    subgraph Actors["External Actors"]
        MEMBER[Team Member]
        ADMIN[Admin]
    end

    subgraph External["External Systems"]
        YOUTUBE[YouTube / YouTube Data API]
        SLACK[Slack Platform]
        BROWSER[Web Browser]
    end

    subgraph System["SilentiumFM"]
        subgraph C3_1["C3-1: API Server :3001"]
            direction TB
            HONO[Hono HTTP API]
            SQLITE[(SQLite DB)]
            SOCKETIO_S[Socket.IO Server]
            AUDIO[Audio Pipeline]
        end

        subgraph C3_2["C3-2: Web App :3000"]
            direction TB
            TANSTACK[TanStack Start SSR]
            SOCKETIO_C[Socket.IO Client]
            WEB_AUDIO[Web Audio Player]
        end

        SHARED["@music-player/shared\n(Types & Constants)"]
    end

    MEMBER -->|"Submit songs, vote"| BROWSER
    ADMIN -->|"Manage queue, broadcast"| BROWSER
    BROWSER -->|"HTTPS"| TANSTACK
    TANSTACK -->|"POST /internal/*"| HONO
    SOCKETIO_S <-->|"WebSocket"| SOCKETIO_C
    HONO --> SQLITE
    AUDIO -->|"yt-dlp"| YOUTUBE
    AUDIO -->|"GET /audio/stream"| WEB_AUDIO
    HONO -->|"Slack API"| SLACK
    SLACK -->|"Slash commands"| HONO
    SHARED -.->|"imported by"| C3_1
    SHARED -.->|"imported by"| C3_2
```

## Containers

| Container | Technology | Responsibility |
|-----------|-----------|----------------|
| [C3-1: API Server](./c3-1-server/README.md) | Hono + Bun, SQLite, Socket.IO | API, database, audio streaming, real-time events |
| [C3-2: Web App](./c3-2-web/README.md) | TanStack Start, React 19, Tailwind v4 | SSR, UI, audio playback, server function proxies |

## Components

### C3-1: API Server

| ID | Component | Responsibility | Code Location |
|----|-----------|----------------|---------------|
| [c3-101](./c3-1-server/c3-101-http-api/README.md) | HTTP API | Hono routes, validation, response envelope | `packages/server/src/routes/` |
| [c3-102](./c3-1-server/c3-102-database/README.md) | Database | SQLite, migrations, demo DB routing | `packages/server/src/lib/db*.ts` |
| [c3-103](./c3-1-server/c3-103-realtime/README.md) | Real-Time | Socket.IO server, event broadcasting | `packages/server/src/lib/io.ts`, `broadcast.ts` |
| [c3-104](./c3-1-server/c3-104-audio-pipeline/README.md) | Audio Pipeline | yt-dlp, FFmpeg, HTTP chunked streaming | `packages/server/src/lib/stream-session.ts`, `ffmpeg-pipeline.ts`, `yt-dlp.ts`, `audio-clients.ts` |
| [c3-105](./c3-1-server/c3-105-auth/README.md) | Auth & Sessions | Slack OAuth, session middleware, demo routing | `packages/server/src/lib/middleware.ts`, `config.ts` |
| [c3-106](./c3-1-server/c3-106-gamification/README.md) | Gamification | Points, achievements, streaks, leaderboard | `packages/server/src/lib/points.ts`, `achievements.ts` |
| [c3-107](./c3-1-server/c3-107-queue-engine/README.md) | Queue Engine | Song submission, now-playing, auto-advance, daily reset | `packages/server/src/lib/add-song.ts`, `now-playing.ts`, `audio-advance.ts`, `reset-scheduler.ts` |
| [c3-108](./c3-1-server/c3-108-slack-integration/README.md) | Slack Integration | Slash commands, notifications, signature verification | `packages/server/src/lib/slack-*.ts`, `routes/slack.ts` |
| [c3-109](./c3-1-server/c3-109-listener-tracking/README.md) | Listener Tracking | In-memory listener dedup, debounced broadcast | `packages/server/src/lib/listener-tracking.ts` |

### C3-2: Web App

| ID | Component | Responsibility | Code Location |
|----|-----------|----------------|---------------|
| [c3-201](./c3-2-web/c3-201-server-functions/README.md) | Server Functions | Proxy layer to API server via `forwardToServer()` | `packages/web/src/lib/*.ts` |
| [c3-202](./c3-2-web/c3-202-audio-player/README.md) | Audio Player | Web Audio API, Ogg Opus decoding, jitter buffer | `packages/web/src/hooks/useAudio*.ts`, `components/NowPlayingBar.tsx` |
| [c3-203](./c3-2-web/c3-203-realtime-state/README.md) | Real-Time State | Socket.IO client, TanStack Query cache invalidation | `packages/web/src/lib/socket.ts`, `hooks/useRealtimeQueue.ts` |
| [c3-204](./c3-2-web/c3-204-pages/README.md) | Pages | Route pages (dashboard, leaderboard, admin, auth) | `packages/web/src/routes/` |
| [c3-205](./c3-2-web/c3-205-ui-components/README.md) | UI Components | Shared components (queue, modals, controls) | `packages/web/src/components/` |
| [c3-206](./c3-2-web/c3-206-demo-mode/README.md) | Demo Mode | Guided tours, demo state, driver.js integration | `packages/web/src/lib/guided-demo-*.ts`, `components/GuidedDemo*.tsx` |

## Shared Library

`@music-player/shared` is a pure TypeScript package (no runtime dependencies) containing all shared types and constants. It is imported by both containers but is not a separately deployable unit.

- **Types:** 50+ interfaces covering users, songs, votes, audio, achievements, Socket.IO events
- **Constants:** 60+ values for game mechanics, audio tuning, session config, demo mode

## Technology Stack

| Layer | Technology |
|-------|-----------|
| Server Runtime | Bun >= 1.1 |
| Server Framework | Hono |
| Database | SQLite (bun:sqlite, WAL mode) |
| Web Framework | TanStack Start (React 19, SSR) |
| Routing | TanStack Router (file-based) |
| Data Fetching | TanStack Query (60s staleTime) |
| Real-Time | Socket.IO |
| Audio Extraction | yt-dlp |
| Audio Encoding | FFmpeg (Ogg Opus) |
| Audio Decoding | ogg-opus-decoder + Web Audio API |
| Styling | Tailwind CSS v4 |
| Animation | Framer Motion |
| Auth | Slack OAuth |
| Linting | Biome |
| Testing | bun:test (server), Vitest (web, shared) |

## Quick Links

- [C3-0: System Context](./c3-0-context/README.md)
- [C3-1: API Server](./c3-1-server/README.md)
- [C3-2: Web App](./c3-2-web/README.md)
- [ADR-001: C3 Adoption](./adr/adr-001-c3-adoption.md)
