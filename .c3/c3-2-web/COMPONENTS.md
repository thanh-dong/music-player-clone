# C3-2XX: Web App Components

## What is a Component? (C4 Definition)

A **Component** is a grouping of related functionality encapsulated behind a well-defined interface. In the web app, components map to functional domains (server functions, audio, pages, etc.) rather than individual React components.

## Components in this Container

| ID | Component | Responsibility | Status |
|----|-----------|----------------|--------|
| [c3-201](./c3-201-server-functions/README.md) | Server Functions | Proxy layer to API server | Complete |
| [c3-202](./c3-202-audio-player/README.md) | Audio Player | Web Audio API decoding and playback | Complete |
| [c3-203](./c3-203-realtime-state/README.md) | Real-Time State | Socket.IO + TanStack Query sync | Complete |
| [c3-204](./c3-204-pages/README.md) | Pages | Route pages for all app sections | Complete |
| [c3-205](./c3-205-ui-components/README.md) | UI Components | Shared presentational components | Complete |
| [c3-206](./c3-206-demo-mode/README.md) | Demo Mode | Guided tours and demo state | Complete |

## Component Relationships

```mermaid
flowchart LR
    c3_204[c3-204\nPages] --> c3_205[c3-205\nUI Components]
    c3_204 --> c3_202[c3-202\nAudio Player]
    c3_204 --> c3_203[c3-203\nReal-Time State]
    c3_205 --> c3_201[c3-201\nServer Functions]
    c3_202 --> c3_203
    c3_206[c3-206\nDemo Mode] --> c3_204
    c3_206 --> c3_205
    c3_201 --> API["C3-1: API Server"]
    c3_203 --> API
    c3_202 --> API
```

## Dependency Matrix

| Component | Depends On | Depended By |
|-----------|-----------|-------------|
| c3-201 Server Functions | C3-1 API Server | c3-205 UI Components |
| c3-202 Audio Player | c3-203 Real-Time State, C3-1 API Server | c3-204 Pages |
| c3-203 Real-Time State | C3-1 API Server (Socket.IO) | c3-202, c3-204 |
| c3-204 Pages | c3-202, c3-203, c3-205 | — |
| c3-205 UI Components | c3-201 Server Functions | c3-204, c3-206 |
| c3-206 Demo Mode | c3-204, c3-205 | — |

## Data Flow

```mermaid
sequenceDiagram
    participant Browser
    participant Pages as c3-204 Pages
    participant UI as c3-205 UI Components
    participant SF as c3-201 Server Functions
    participant RT as c3-203 Real-Time State
    participant Audio as c3-202 Audio Player
    participant API as C3-1: API Server

    Browser->>Pages: Navigate to dashboard
    Pages->>SF: fetchTodayPlaylist()
    SF->>API: POST /internal/playlist/today
    API-->>SF: { songs }
    SF-->>Pages: Playlist data
    Pages->>UI: Render PlaylistQueueSection
    Pages->>Audio: Render NowPlayingBar
    Audio->>API: GET /audio/stream
    API-->>Audio: Ogg Opus chunks
    RT->>API: Socket.IO connect
    API-->>RT: queue:updated event
    RT->>RT: Invalidate query cache
    Pages->>Pages: Re-render with fresh data
```
