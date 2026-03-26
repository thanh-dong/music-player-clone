# c3-103: Real-Time

> Part of [C3-1: API Server](../README.md)

## Overview

| Aspect | Value |
|--------|-------|
| **Technology** | Socket.IO |
| **Code Location** | `packages/server/src/lib/io.ts`, `broadcast.ts` |
| **Events** | 18 event types |
| **Demo Isolation** | Socket.IO rooms |

Server-side real-time event broadcasting to connected browser clients. Handles queue updates, audio events, admin events, and leaderboard changes.

## Component Diagram

```mermaid
flowchart TB
    subgraph c3_103["c3-103: Real-Time"]
        IO["Socket.IO Server"]
        BROADCAST["Broadcast Functions"]
        DEMO_ROOM["Demo Room Isolation"]
    end

    c3_102["c3-102 Database"] --> BROADCAST
    BROADCAST --> IO
    IO -->|"Production events"| PROD_CLIENTS["Production Clients"]
    IO -->|"io.to('demo')"| DEMO_CLIENTS["Demo Clients"]
```

## Event Types

### Queue Events

| Event | Payload | Trigger |
|-------|---------|---------|
| `queue:updated` | `PlaylistSong[]` | Vote toggle, song add/remove, status change |
| `song:added` | `{ song }` | New song submitted |
| `song:removed` | `{ songId }` | Song removed from queue |
| `nowplaying:changed` | `NowPlaying` | Auto-advance to next song |
| `leaderboard:updated` | — | Points change (debounced 500ms) |
| `queue:reset` | — | Daily midnight reset |

### Audio Events

| Event | Payload | Trigger |
|-------|---------|---------|
| `audio:ready` | `AudioStreamInfo` | FFmpeg stream started |
| `audio:paused` | `{ position }` | Admin pause broadcast |
| `audio:seeked` | `AudioSeekedPayload` | Admin seek to position |
| `audio:finished` | — | Song playback complete |
| `audio:error` | `{ error }` | Stream error |

### Listener Events

| Event | Payload | Trigger |
|-------|---------|---------|
| `listener:join` | `ListenerInfo` | Client starts playing audio |
| `listener:leave` | `{ slack_id }` | Client stops playing audio |
| `listener:request` | — | Client requests current listener list |
| `listeners:updated` | `ListenerInfo[]` | Server broadcasts updated list (debounced 2s) |

### Admin Events

| Event | Payload | Trigger |
|-------|---------|---------|
| `flagged:updated` | — | Song flagged/resolved |
| `blacklist:updated` | — | Blacklist modified |
| `users:updated` | — | User admin status changed |

## Demo Room Isolation

Clients connecting with `?demo=true` query param join the `"demo"` Socket.IO room. All broadcast functions check `isDemoContext()` and emit to the appropriate target:

- **Production:** `io.emit(event, data)`
- **Demo:** `io.to("demo").emit(event, data)`

## Queue Ranking Query

`getRankedSongs()` returns active songs for today, ordered by:
1. `vote_count DESC` (most votes first)
2. `played ASC` (unplayed before replayed)
3. `created_at ASC` (oldest first as tiebreaker)

## Dependencies

| Depends On | Purpose |
|------------|---------|
| c3-102 Database | Query queue and leaderboard data |

| Depended By | Purpose |
|-------------|---------|
| c3-104 Audio Pipeline | Broadcast audio events |
| c3-107 Queue Engine | Broadcast queue/leaderboard events |
| c3-109 Listener Tracking | Broadcast listener list updates |
