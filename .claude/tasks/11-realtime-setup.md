# Task 11 — Realtime Setup (Socket.IO, Phase 1)

## Goal

Attach Socket.IO to the existing Hono + Bun server and wire up the client so the queue updates live for all connected users.

## Depends On

- `04-add-song.md` — add-song route must exist to emit `song:added`
- `05-voting.md` — vote route must exist to emit `queue:updated`
- `06-playlist-queue.md` — midnight reset job must exist to emit `queue:reset`
- `07-flagging.md` — flagging route must emit `song:removed`

## Scope

### 1. Shared types (`@music-player/shared`)

Add to `packages/shared/src/types.ts`:

```ts
export const SocketEvent = {
  QUEUE_UPDATED: "queue:updated",
  SONG_ADDED: "song:added",
  SONG_REMOVED: "song:removed",
  NOWPLAYING_CHANGED: "nowplaying:changed",
  LEADERBOARD_UPDATED: "leaderboard:updated",
  QUEUE_RESET: "queue:reset",
} as const

export type SocketEventMap = {
  [SocketEvent.QUEUE_UPDATED]: RankedSong[]
  [SocketEvent.SONG_ADDED]: Song
  [SocketEvent.SONG_REMOVED]: { songId: string; reason: string }
  [SocketEvent.NOWPLAYING_CHANGED]: Song | null
  [SocketEvent.LEADERBOARD_UPDATED]: LeaderboardEntry[]
  [SocketEvent.QUEUE_RESET]: { date: string }
}
```

Re-export from `packages/shared/src/index.ts`.

### 2. Server setup (`@music-player/server`)

Add dependencies: `socket.io`, `@socket.io/bun-engine`

In `packages/server/src/index.ts`:
- Create a `Server` instance from `socket.io`
- Attach to Bun's HTTP server via `@socket.io/bun-engine`
- Export `io` for use by route handlers and jobs
- CORS: allow origin from `VITE_SOCKET_SERVER_URL` env var

Create `packages/server/src/lib/broadcast.ts`:
- `broadcastQueueUpdated(songs: RankedSong[])` → `io.emit(SocketEvent.QUEUE_UPDATED, songs)`
- `broadcastSongAdded(song: Song)` → `io.emit(SocketEvent.SONG_ADDED, song)`
- `broadcastSongRemoved(songId: string, reason: string)` → `io.emit(SocketEvent.SONG_REMOVED, { songId, reason })`
- `broadcastQueueReset(date: string)` → `io.emit(SocketEvent.QUEUE_RESET, { date })`

### 3. Emit points in existing routes

Wire broadcast calls into:
- Add-song route: call `broadcastSongAdded` + `broadcastQueueUpdated` after DB insert
- Vote route: call `broadcastQueueUpdated` after vote toggle
- Flagging route: call `broadcastSongRemoved` when auto-suspend threshold reached; call `broadcastQueueUpdated`
- Blacklist route: call `broadcastSongRemoved` for each removed song; call `broadcastQueueUpdated`
- Midnight reset job: call `broadcastQueueReset` after archive + clear

### 4. Client setup (`@music-player/web`)

Add dependency: `socket.io-client`

Add to `.env` and `.env.example`:
```
VITE_SOCKET_SERVER_URL=http://localhost:3001
```

Create `packages/web/src/lib/socket.ts`:
```ts
import { io } from "socket.io-client"

export const socket = io(import.meta.env.VITE_SOCKET_SERVER_URL, {
  autoConnect: true,
})
```

Create `packages/web/src/hooks/useRealtimeQueue.ts`:
- On mount: subscribe to `queue:updated`, `song:added`, `song:removed`, `queue:reset`
- `queue:updated` → `queryClient.setQueryData(["queue", "today"], songs)`
- `queue:reset` → `queryClient.setQueryData(["queue", "today"], [])`
- On unmount: unsubscribe all listeners
- `socket.on("disconnect")` → set `isOffline = true`
- `socket.on("connect")` → set `isOffline = false`, call `queryClient.invalidateQueries(["queue", "today"])` to resync

Offline banner: render a fixed top banner when `isOffline` is true. Disable vote + add-song buttons while offline.

Queue + leaderboard TanStack Query configs: set `staleTime: Infinity` so Socket.IO is the sole updater.

## Acceptance Criteria

- [ ] Voting on a song updates vote count + queue rank for all open browser tabs simultaneously
- [ ] Adding a song appends it to the queue in all open tabs without page refresh
- [ ] Flagging a song past the threshold removes it from the queue in all open tabs
- [ ] Midnight reset clears the queue in all open tabs and shows "Add your songs for today"
- [ ] Disconnecting from Socket.IO shows an offline banner and disables action buttons
- [ ] Reconnecting hides the banner and resyncs the queue

## Notes

- `RankedSong` is `Song` with a `voteCount: number` and `rank: number` field added — define in shared types
- Do not emit `nowplaying:changed` or `leaderboard:updated` in this task — those belong to tasks 23 and 24
- `staleTime: Infinity` means the initial page load still needs a normal HTTP fetch; Socket.IO only takes over after that
