# C3-2: Web App (Container)

> Part of the [C3 Architecture](../README.md) based on the [C4 Model](https://c4model.com/)

## What is a Container? (C4 Definition)

A **Container** is a separately runnable/deployable unit that executes code or stores data. This container handles both server-side rendering and client-side interactivity.

> **Note:** This is NOT a Docker container — it is a runtime application boundary.

## Overview

| Aspect | Value |
|--------|-------|
| **Package** | `@music-player/web` |
| **Runtime** | Node.js >= 20 |
| **Framework** | TanStack Start (SSR) + TanStack Router |
| **Port** | 3000 |
| **UI** | React 19, Tailwind CSS v4, Framer Motion |
| **Data** | TanStack Query (60s staleTime) |
| **Real-Time** | Socket.IO client |
| **Audio** | ogg-opus-decoder + Web Audio API |
| **Role** | SSR, server function proxies, UI, audio playback |

## Container Diagram

```mermaid
flowchart TB
    BROWSER["Browser"]
    API["C3-1: API Server\n(:3001)"]

    subgraph C3_2["C3-2: Web App (:3000)"]
        c3_201["c3-201\nServer Functions"]
        c3_202["c3-202\nAudio Player"]
        c3_203["c3-203\nReal-Time State"]
        c3_204["c3-204\nPages"]
        c3_205["c3-205\nUI Components"]
        c3_206["c3-206\nDemo Mode"]
    end

    BROWSER -->|"HTTPS"| c3_204
    c3_204 --> c3_205
    c3_204 --> c3_202
    c3_204 --> c3_203
    c3_205 --> c3_201
    c3_201 -->|"POST /internal/*"| API
    c3_203 <-->|"Socket.IO"| API
    c3_202 -->|"GET /audio/stream"| API
    c3_206 --> c3_204
    c3_206 --> c3_205
```

## Components

| ID | Component | Responsibility | Code Location |
|----|-----------|----------------|---------------|
| [c3-201](./c3-201-server-functions/README.md) | Server Functions | Proxy layer to API via `forwardToServer()` | `src/lib/*.ts` |
| [c3-202](./c3-202-audio-player/README.md) | Audio Player | Web Audio API, Ogg Opus decoding, jitter buffer | `src/hooks/useAudio*.ts`, `src/components/NowPlayingBar.tsx` |
| [c3-203](./c3-203-realtime-state/README.md) | Real-Time State | Socket.IO client, TanStack Query invalidation | `src/lib/socket.ts`, `src/hooks/useRealtimeQueue.ts` |
| [c3-204](./c3-204-pages/README.md) | Pages | Route pages (dashboard, leaderboard, admin, auth) | `src/routes/` |
| [c3-205](./c3-205-ui-components/README.md) | UI Components | Queue, modals, controls, admin broadcast | `src/components/` |
| [c3-206](./c3-206-demo-mode/README.md) | Demo Mode | Guided tours, demo state, driver.js | `src/lib/guided-demo-*.ts`, `src/components/GuidedDemo*.tsx` |

## Technology Stack

| Technology | Purpose |
|-----------|---------|
| TanStack Start | SSR framework (React 19) |
| TanStack Router | File-based routing |
| TanStack Query | Data fetching, caching (60s stale) |
| Socket.IO Client | Real-time event subscription |
| ogg-opus-decoder | Ogg Opus audio decoding (~1.5MB) |
| Web Audio API | Audio scheduling and playback |
| Tailwind CSS v4 | Utility-first styling (dark theme) |
| Framer Motion | Animations (vote buttons, modals) |
| driver.js | Guided demo tour overlays |
| Lucide React | Icon library |
| Zod | Input validation |

## Directory Structure

```
packages/web/src/
├── router.tsx                TanStack Router setup
├── routeTree.gen.ts          Auto-generated (DO NOT EDIT)
├── styles/app.css            Tailwind v4 + design tokens
├── routes/
│   ├── __root.tsx            Root layout (QueryClient, fonts)
│   ├── login.tsx             Slack OAuth login page
│   ├── auth/                 OAuth callback routes
│   ├── _app.tsx              Protected app shell
│   └── _app/                 App pages
│       ├── index.tsx         Dashboard
│       ├── leaderboard.tsx   Leaderboard
│       ├── history.tsx       Song history
│       ├── devtool.tsx       DevTool / demo control
│       └── admin/            Admin pages
├── components/               UI components (30+)
│   └── PageWrapper.tsx       Shared page layout (weather + jamming)
├── hooks/
│   ├── useAudioPlayer.ts     Web Audio API decoding + scheduling
│   ├── useAudioStream.ts     HTTP stream + Socket.IO coordination
│   ├── useListeners.ts       Emit listener join/leave on stream state
│   ├── useListenerCount.ts   Subscribe to listener store
│   ├── useWeather.ts         HCM weather fetch + localStorage cache
│   └── ...                   Other hooks
├── contexts/                 React contexts
└── lib/
    ├── listener-store.ts     Module-level listener store (pre-mount capture)
    └── ...                   Server functions + utilities
```

## Data Flow

```mermaid
sequenceDiagram
    participant User
    participant Component as UI Component
    participant Hook as useRealtimeQueue
    participant SF as Server Function
    participant API as C3-1: API Server
    participant Socket as Socket.IO

    User->>Component: Click vote button
    Component->>SF: toggleVote(songId)
    SF->>API: POST /internal/votes/toggle
    API-->>SF: { success, data }
    SF-->>Component: Updated vote data
    API->>Socket: queue:updated
    Socket->>Hook: Event received
    Hook->>Hook: Invalidate TanStack Query cache
    Hook-->>Component: Re-render with fresh data
```

## Key Patterns

1. **Server Functions:** All mutations use `createServerFn()` → `forwardToServer()` to proxy to API server
2. **Optimistic Updates:** Vote toggles update UI immediately, roll back on error
3. **Real-Time Sync:** Socket.IO events invalidate TanStack Query caches
4. **Lazy Loading:** Admin controls, demo driver, broadcast controls are code-split
5. **Custom Hooks:** `useAudioPlayer`, `useAudioStream`, `usePlayController`, `useRealtimeQueue`, `useListeners`, `useWeather`
6. **Module-Level Stores:** `listener-store.ts` captures Socket.IO broadcasts before React mounts via `useSyncExternalStore`

## See Also

- [C3-0: System Context](../c3-0-context/README.md)
- [C3-1: API Server](../c3-1-server/README.md)
- [Components Overview](./COMPONENTS.md)
