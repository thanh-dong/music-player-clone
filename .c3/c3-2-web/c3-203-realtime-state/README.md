# c3-203: Real-Time State

> Part of [C3-2: Web App](../README.md)

## Overview

| Aspect | Value |
|--------|-------|
| **Code Location** | `packages/web/src/lib/socket.ts`, `hooks/useRealtimeQueue.ts`, `lib/query-client.ts` |
| **Real-Time** | Socket.IO client |
| **Caching** | TanStack Query (staleTime: 60s) |

Dual data freshness strategy: Socket.IO for instant event-driven cache invalidation, with TanStack Query polling as fallback when Socket.IO is disconnected.

## Component Diagram

```mermaid
flowchart TB
    subgraph c3_203["c3-203: Real-Time State"]
        SOCKET["Socket.IO Client\n(socket.ts)"]
        REALTIME["useRealtimeQueue\n(event → invalidation)"]
        QUERY["TanStack Query\n(query-client.ts)"]
    end

    API["C3-1: API Server"]
    COMPONENTS["c3-204/205\nPages & Components"]

    API <-->|"WebSocket"| SOCKET
    SOCKET -->|"Events"| REALTIME
    REALTIME -->|"invalidateQueries()"| QUERY
    QUERY <-->|"Reads"| COMPONENTS
```

## Socket.IO Client

### Connection

- Connects to API server URL (from `VITE_SERVER_URL` or same origin)
- Sends credentials (cookies) for session
- Demo mode: reconnects with `?demo=true` query param for room isolation

### Events Subscribed

| Category | Events |
|----------|--------|
| Queue | `queue:updated`, `song:added`, `song:removed`, `nowplaying:changed`, `queue:reset` |
| Audio | `audio:ready`, `audio:paused`, `audio:seeked`, `audio:finished`, `audio:error` |
| Admin | `flagged:updated`, `blacklist:updated`, `users:updated` |
| Leaderboard | `leaderboard:updated` |
| Listener | `listener:join`, `listener:leave`, `listener:request`, `listeners:updated` |
| Connection | `connect`, `disconnect`, `connect_error` |

## useRealtimeQueue Hook

Maps Socket.IO events to TanStack Query cache invalidations:

| Event | Invalidated Queries |
|-------|-------------------|
| `queue:updated` | playlist, dashboard stats |
| `song:added` | playlist, dashboard stats, today count |
| `song:removed` | playlist, dashboard stats |
| `nowplaying:changed` | now-playing, playlist |
| `queue:reset` | playlist, dashboard stats, leaderboard |
| `leaderboard:updated` | leaderboard rankings |
| `flagged:updated` | flagged songs list |
| `blacklist:updated` | blacklisted songs, blocked genres |
| `users:updated` | users list |

### Offline Detection

Returns `{ isOffline: boolean }` based on Socket.IO connection state. Used by the app shell to show an offline indicator banner.

## TanStack Query Configuration

| Setting | Value | Rationale |
|---------|-------|-----------|
| `staleTime` | 60,000ms | Match Socket.IO poll interval |
| `refetchOnWindowFocus` | false | Avoid unnecessary refetches |
| Fallback polling | 60s intervals | When Socket.IO disconnected |

## Dependencies

| Depends On | Purpose |
|------------|---------|
| C3-1 API Server | Socket.IO WebSocket connection |

| Depended By | Purpose |
|-------------|---------|
| c3-202 Audio Player | Audio event subscription |
| c3-204 Pages | Cache invalidation triggers re-renders |
