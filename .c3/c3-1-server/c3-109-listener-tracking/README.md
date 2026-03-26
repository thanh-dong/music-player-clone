# c3-109: Listener Tracking

> Part of [C3-1: API Server](../README.md)

## Overview

| Aspect | Value |
|--------|-------|
| **Code Location** | `packages/server/src/lib/listener-tracking.ts`, `io.ts` (connection handler) |
| **Storage** | In-memory maps (not persisted) |
| **Broadcast** | Debounced via `LISTENER_BROADCAST_DEBOUNCE_MS` (2000ms) |

Tracks which users are actively listening to audio. Deduplicates by Slack ID (one entry per user regardless of tabs), broadcasts updates to all production clients via Socket.IO.

## Component Diagram

```mermaid
flowchart TB
    subgraph c3_109["c3-109: Listener Tracking"]
        STORE["In-Memory Store\n(listenersBySocket + socketsBySlackId)"]
        DEDUP["Deduplication\n(by slack_id)"]
        DEBOUNCE["Debounced Broadcast\n(2s interval)"]
    end

    SOCKET["c3-103 Real-Time\n(Socket.IO)"]
    BROWSER["Browser Clients"]

    BROWSER -->|"listener:join"| SOCKET
    BROWSER -->|"listener:leave"| SOCKET
    SOCKET --> STORE
    STORE --> DEDUP
    DEDUP --> DEBOUNCE
    DEBOUNCE -->|"listeners:updated"| SOCKET
    SOCKET -->|"ListenerInfo[]"| BROWSER
```

## Data Model

```typescript
// Stored per socket connection
Map<socketId, ListenerInfo>   // listenersBySocket
Map<slackId, socketId>        // socketsBySlackId (reverse index)

interface ListenerInfo {
  slack_id: string;
  display_name: string;
  avatar_url: string | null;
}
```

## Event Flow

| Event | Direction | Behavior |
|-------|-----------|----------|
| `listener:join` | Client → Server | `addListener(socketId, info)` — stores listener, schedules broadcast |
| `listener:leave` | Client → Server | `removeListener(socketId, slackId)` — removes listener, schedules broadcast |
| `listener:request` | Client → Server | Emits current `getUniqueListeners()` back to requesting socket |
| `listeners:updated` | Server → Clients | Broadcasts deduplicated `ListenerInfo[]` to all production clients |
| `disconnect` | Socket.IO | `removeListenerBySocketId(socketId)` — cleanup on disconnect |

## Key Behaviors

- **Deduplication:** If a user opens multiple tabs, only one `ListenerInfo` entry exists (keyed by `slack_id`). New connections overwrite the socket mapping.
- **Debounced broadcast:** State changes are coalesced — rapid join/leave events (e.g. page refresh) produce at most one broadcast per 2 seconds.
- **Demo isolation:** Listeners are tracked only for production connections. Demo room sockets are skipped.
- **No-op suppression:** Broadcast skipped if listener list hasn't actually changed since last emission.
- **Initial sync:** On new Socket.IO connection, the current listener list is immediately emitted to the connecting client.

## Dependencies

| Depends On | Purpose |
|------------|---------|
| c3-103 Real-Time | Socket.IO event transport |

| Depended By | Purpose |
|-------------|---------|
| c3-101 HTTP API | — (no HTTP endpoints, Socket.IO only) |
