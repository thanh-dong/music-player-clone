# C3-1XX: API Server Components

## What is a Component? (C4 Definition)

A **Component** is a grouping of related functionality encapsulated behind a well-defined interface. Components within a container collaborate to deliver the container's responsibilities.

## Components in this Container

| ID | Component | Responsibility | Status |
|----|-----------|----------------|--------|
| [c3-101](./c3-101-http-api/README.md) | HTTP API | Hono routes, Zod validation, response envelope | Complete |
| [c3-102](./c3-102-database/README.md) | Database | SQLite, migrations, AsyncLocalStorage proxy | Complete |
| [c3-103](./c3-103-realtime/README.md) | Real-Time | Socket.IO server, 18 event broadcasts | Complete |
| [c3-104](./c3-104-audio-pipeline/README.md) | Audio Pipeline | yt-dlp, FFmpeg, stream sessions, client registry | Complete |
| [c3-105](./c3-105-auth/README.md) | Auth & Sessions | Session validation, admin guard, demo context | Complete |
| [c3-106](./c3-106-gamification/README.md) | Gamification | Points, 7 achievements, streak tracking | Complete |
| [c3-107](./c3-107-queue-engine/README.md) | Queue Engine | Song add, now-playing, auto-advance, daily reset | Complete |
| [c3-108](./c3-108-slack-integration/README.md) | Slack Integration | Slash commands, bot notifications, signature verify | Complete |
| [c3-109](./c3-109-listener-tracking/README.md) | Listener Tracking | In-memory listener dedup, debounced broadcast | Complete |

## Component Relationships

```mermaid
flowchart LR
    c3_101[c3-101\nHTTP API] --> c3_105[c3-105\nAuth]
    c3_101 --> c3_107[c3-107\nQueue Engine]
    c3_101 --> c3_106[c3-106\nGamification]
    c3_101 --> c3_104[c3-104\nAudio Pipeline]
    c3_107 --> c3_102[c3-102\nDatabase]
    c3_107 --> c3_104
    c3_107 --> c3_106
    c3_107 --> c3_103[c3-103\nReal-Time]
    c3_104 --> c3_103
    c3_106 --> c3_102
    c3_105 --> c3_102
    c3_108[c3-108\nSlack] --> c3_107
    c3_109[c3-109\nListener Tracking] --> c3_103
    c3_103 --> c3_102
```

## Dependency Matrix

| Component | Depends On | Depended By |
|-----------|-----------|-------------|
| c3-101 HTTP API | c3-102, c3-104, c3-105, c3-106, c3-107 | — |
| c3-102 Database | — | c3-101, c3-103, c3-105, c3-106, c3-107, c3-108 |
| c3-103 Real-Time | c3-102 | c3-104, c3-107, c3-109 |
| c3-104 Audio Pipeline | c3-103 | c3-101, c3-107 |
| c3-105 Auth | c3-102 | c3-101 |
| c3-106 Gamification | c3-102 | c3-101, c3-107 |
| c3-107 Queue Engine | c3-102, c3-103, c3-104, c3-106 | c3-101, c3-108 |
| c3-108 Slack | c3-107 | c3-101 |
| c3-109 Listener Tracking | c3-103 | — |

## Data Flow

```mermaid
sequenceDiagram
    participant Client
    participant c3_101 as c3-101 HTTP API
    participant c3_105 as c3-105 Auth
    participant c3_107 as c3-107 Queue Engine
    participant c3_102 as c3-102 Database
    participant c3_106 as c3-106 Gamification
    participant c3_103 as c3-103 Real-Time
    participant c3_104 as c3-104 Audio Pipeline

    Client->>c3_101: POST /internal/songs/add
    c3_101->>c3_105: Validate session
    c3_105->>c3_102: Lookup session
    c3_105-->>c3_101: AuthenticatedUser
    c3_101->>c3_107: addSongCore()
    c3_107->>c3_102: Insert song + auto-vote
    c3_107->>c3_106: awardPoints()
    c3_106->>c3_102: Update points + event
    c3_107->>c3_103: broadcastQueueUpdated()
    c3_103-->>Client: Socket.IO: queue:updated
    c3_107->>c3_104: checkNowPlaying()
    c3_104->>c3_104: playAudio() if queue was empty
    c3_101-->>Client: { success: true, song }
```
