# Plan: Task 11 — Realtime Setup (Socket.IO, Phase 1)

## Overview

Attach Socket.IO to the existing Hono + Bun HTTP server and wire up the React client so the queue updates live for all connected users. This is a pure infrastructure/realtime task — no design file applies.

## Design Reference

No UI design file for this task. This is a backend + client infrastructure task. The offline banner described in the task spec should use the existing Tailwind design tokens from the codebase:
- Background: `bg-yellow-accent` or `bg-surface` with border
- Text: `text-page-bg` or `text-text-primary`
- Fixed top banner: `fixed top-0 left-0 right-0 z-50`

---

## Current State

### What Exists
- **Server**: Hono + Bun at port 3001. Entry point: `packages/server/src/index.ts` exports `{ port, fetch }` to Bun's HTTP server.
- **Routes**: All in `packages/server/src/routes/internal.ts` — add-song, vote toggle, flag, blacklist, playlist.
- **Shared types**: `packages/shared/src/types.ts` — `Song`, `SongWithVotes`, `PlaylistSong`, etc. No `RankedSong`, `SocketEvent`, `SocketEventMap` yet.
- **Client**: TanStack Start app using React Query. Polling-based: `staleTime: 30_000`, `refetchInterval: PLAYLIST_POLL_INTERVAL_MS`.
- **No Socket.IO** packages installed anywhere.

### Key Patterns
- Server entry: `export default { port: PORT, fetch: app.fetch }` — Bun's native HTTP server.
- All routes use `{ success, error?, data? }` envelope.
- DB queries use parameterized prepared statements.
- Client uses `useSuspenseQuery` with query keys: `["songs-today", filter]`, `["playlist", "today"]`.

### Broadcast Trigger Points
After research, these are the exact locations in `internal.ts` that need broadcast calls:

1. **Add-song** (`POST /songs/add`, ~line 671): After `RETURNING *` insert → `broadcastSongAdded(song)` + `broadcastQueueUpdated(rankedSongs)`
2. **Vote toggle** (`POST /votes/toggle`, ~line 760): After vote insert/delete → `broadcastQueueUpdated(rankedSongs)`
3. **Flag** (`POST /songs/flag`, ~line 919): When `suspended = true` → `broadcastSongRemoved(songId, "flagged")` + `broadcastQueueUpdated(rankedSongs)`
4. **Blacklist add** (`POST /admin/blacklist/songs/add`, ~line 258): After `UPDATE songs SET status = 'blacklisted'` → `broadcastSongRemoved(youtubeId, "blacklisted")` + `broadcastQueueUpdated(rankedSongs)`
5. **Genre block** (`POST /admin/blacklist/genres/set`, ~line 336): When `data.blocked = true` → `broadcastQueueUpdated(rankedSongs)` for each blacklisted song
6. **Midnight reset** (`reset-scheduler.ts`, `runDailyReset`): After archive → `broadcastQueueReset(today)`

### Helper Needed: `getRankedSongs()`
All `broadcastQueueUpdated` calls need the current ranked queue. A shared helper in `broadcast.ts` or `reset-scheduler.ts` will query:
```sql
SELECT s.id, s.youtube_id, s.title, s.thumbnail_url, s.added_by, s.date, s.status, s.created_at,
       COUNT(DISTINCT v.user_id) AS vote_count,
       ROW_NUMBER() OVER (ORDER BY COUNT(DISTINCT v.user_id) DESC, s.created_at ASC) AS rank
FROM songs s
LEFT JOIN votes v ON v.song_id = s.id
WHERE s.date = ? AND s.status = 'active'
GROUP BY s.id
ORDER BY vote_count DESC, s.created_at ASC
```

---

## Task Breakdown

### Task 1: Add `RankedSong`, `SocketEvent`, `SocketEventMap` to shared types

**File**: `packages/shared/src/types.ts`

Add after existing interfaces:

```ts
export interface RankedSong {
  id: number
  youtube_id: string
  title: string
  thumbnail_url: string | null
  added_by: string
  date: string
  status: string
  created_at: string
  vote_count: number
  rank: number
}

export const SocketEvent = {
  QUEUE_UPDATED: "queue:updated",
  SONG_ADDED: "song:added",
  SONG_REMOVED: "song:removed",
  NOWPLAYING_CHANGED: "nowplaying:changed",
  LEADERBOARD_UPDATED: "leaderboard:updated",
  QUEUE_RESET: "queue:reset",
} as const

export type SocketEventName = (typeof SocketEvent)[keyof typeof SocketEvent]

export type SocketEventMap = {
  [SocketEvent.QUEUE_UPDATED]: RankedSong[]
  [SocketEvent.SONG_ADDED]: Song
  [SocketEvent.SONG_REMOVED]: { songId: string; reason: string }
  [SocketEvent.NOWPLAYING_CHANGED]: Song | null
  [SocketEvent.LEADERBOARD_UPDATED]: LeaderboardEntry[]
  [SocketEvent.QUEUE_RESET]: { date: string }
}
```

Note: `LeaderboardEntry` doesn't exist yet — declare a placeholder type:
```ts
export interface LeaderboardEntry {
  slack_id: string
  display_name: string
  avatar_url: string | null
  points: number
  rank: number
}
```

`packages/shared/src/index.ts` already re-exports everything via `export * from "./types.js"` — no change needed.

**Acceptance**: `pnpm -r typecheck` passes.

---

### Task 2: Install Socket.IO packages

**Server**: `pnpm --filter @music-player/server add socket.io @socket.io/bun-engine`

**Web**: `pnpm --filter @music-player/web add socket.io-client`

**Acceptance**: `pnpm install` succeeds. Packages appear in respective `package.json`.

---

### Task 3: Wire Socket.IO into server entry point

**File**: `packages/server/src/index.ts`

Current:
```ts
export default { port: PORT, fetch: app.fetch };
```

New pattern using `@socket.io/bun-engine`:
```ts
import { Server } from "socket.io"
import { createBunWebSocketHandler } from "@socket.io/bun-engine"
import { WEB_APP_URL } from "./lib/config.js"

const io = new Server({
  cors: { origin: WEB_APP_URL, credentials: true },
})

const handler = createBunWebSocketHandler(io)

export { io }

export default {
  port: PORT,
  fetch: app.fetch,
  websocket: handler,
}
```

Add `WEB_APP_URL` to config if not already exported (it is — checked: `packages/server/src/lib/config.ts` exports it).

**Notes**:
- `@socket.io/bun-engine` provides the `createBunWebSocketHandler` that bridges Socket.IO to Bun's native WebSocket.
- Export `io` so route handlers and jobs can import it.
- CORS origin uses `WEB_APP_URL` (env var, already in `.env.example` as `http://localhost:3000`).

**Acceptance**: Server starts without errors. `/health` endpoint still responds.

---

### Task 4: Create `packages/server/src/lib/broadcast.ts`

This module centralises all Socket.IO emit calls and the `getRankedSongs()` helper.

```ts
import type { RankedSong, Song } from "@music-player/shared"
import { SocketEvent } from "@music-player/shared"
import { io } from "../../index.js"
import db from "./db.js"
import { todayHCM } from "./time.js"

export function getRankedSongs(): RankedSong[] {
  const today = todayHCM()
  type Row = RankedSong & { vote_count: number }
  const rows = db.prepare(
    `SELECT s.id, s.youtube_id, s.title, s.thumbnail_url, s.added_by, s.date, s.status, s.created_at,
            COUNT(DISTINCT v.user_id) AS vote_count
     FROM songs s
     LEFT JOIN votes v ON v.song_id = s.id
     WHERE s.date = ?1 AND s.status = 'active'
     GROUP BY s.id
     ORDER BY vote_count DESC, s.created_at ASC`
  ).all(today) as Row[]

  return rows.map((row, index) => ({ ...row, rank: index + 1 }))
}

export function broadcastQueueUpdated(songs: RankedSong[]): void {
  io.emit(SocketEvent.QUEUE_UPDATED, songs)
}

export function broadcastSongAdded(song: Song): void {
  io.emit(SocketEvent.SONG_ADDED, song)
}

export function broadcastSongRemoved(songId: string, reason: string): void {
  io.emit(SocketEvent.SONG_REMOVED, { songId, reason })
}

export function broadcastQueueReset(date: string): void {
  io.emit(SocketEvent.QUEUE_RESET, { date })
}
```

**Note on circular import**: `broadcast.ts` imports `io` from `../../index.js`. This creates a potential circular dependency since `index.ts` imports routes. To avoid this, create `packages/server/src/lib/io.ts` as the single source of truth for the `io` instance, then import it in both `index.ts` and `broadcast.ts`.

Revised approach:

**`packages/server/src/lib/io.ts`** (new file):
```ts
import { Server } from "socket.io"
import type { SocketEventMap } from "@music-player/shared"
import { WEB_APP_URL } from "./config.js"

export const io = new Server<Record<string, never>, SocketEventMap>({
  cors: { origin: WEB_APP_URL, credentials: true },
})
```

**`packages/server/src/index.ts`** updated:
```ts
import { io } from "./lib/io.js"
import { createBunWebSocketHandler } from "@socket.io/bun-engine"
// ... existing imports
const handler = createBunWebSocketHandler(io)

export default {
  port: PORT,
  fetch: app.fetch,
  websocket: handler,
}
```

**`packages/server/src/lib/broadcast.ts`** imports from `./io.js` instead.

**Acceptance**: `pnpm -r typecheck` passes.

---

### Task 5: Wire broadcast calls into existing routes (`internal.ts`)

Add imports at top of `packages/server/src/routes/internal.ts`:
```ts
import { broadcastQueueUpdated, broadcastSongAdded, broadcastSongRemoved, getRankedSongs } from "../lib/broadcast.js"
```

#### 5a. Add-song route (~line 677)
After `const song = db.prepare(...).get(...)`:
```ts
// After insert
broadcastSongAdded(song)
broadcastQueueUpdated(getRankedSongs())
```

#### 5b. Vote toggle route (~line 760)
After the vote insert/delete and count query:
```ts
broadcastQueueUpdated(getRankedSongs())
```

#### 5c. Flag route (~line 919)
Inside the `if (flagCount >= FLAG_THRESHOLD && song.status === "active")` block, after `suspended = true`:
```ts
broadcastSongRemoved(String(data.song_id), "flagged")
broadcastQueueUpdated(getRankedSongs())
```

Also broadcast queue updated when flag is added (even if not suspended yet), so vote counts stay fresh — add after the flag insert:
```ts
// Only broadcast full queue update when suspended (removal), not on every flag
```
Actually per the task spec: "call `broadcastSongRemoved` when auto-suspend threshold reached; call `broadcastQueueUpdated`" — so only when suspended.

#### 5d. Blacklist add route (~line 258)
After `UPDATE songs SET status = 'blacklisted'`:
```ts
// Emit removal for each blacklisted song today
const blacklistedSongs = db.prepare(
  `SELECT id FROM songs WHERE youtube_id = ?1 AND date = ?2`
).all(data.youtube_id, today) as Array<{ id: number }>

for (const s of blacklistedSongs) {
  broadcastSongRemoved(String(s.id), "blacklisted")
}
broadcastQueueUpdated(getRankedSongs())
```

Wait — the task says `broadcastSongRemoved` for "each removed song". The `songId` in `SocketEventMap` is typed as `string`. Looking at the task spec: `{ songId: string; reason: string }`. The song `id` is a number in the DB. We'll pass `String(song.id)`.

#### 5e. Genre block route (~line 336)
When `data.blocked = true`, after blacklisting songs with matching genre:
```ts
const blockedRows = db.prepare(
  `SELECT id FROM songs WHERE date = ?1 AND LOWER(genre) = ?2 AND status = 'blacklisted'`
).all(today, normalizedGenre) as Array<{ id: number }>

for (const s of blockedRows) {
  broadcastSongRemoved(String(s.id), "genre_blocked")
}
broadcastQueueUpdated(getRankedSongs())
```

**Note**: The above `SELECT` runs after the `UPDATE`, so these are the just-blacklisted songs.

**Acceptance**: Voting, adding a song, and flagging to threshold all trigger WebSocket events visible in browser DevTools > Network > WS.

---

### Task 6: Wire broadcast calls into midnight reset job

**File**: `packages/server/src/lib/reset-scheduler.ts`

Add import:
```ts
import { broadcastQueueReset } from "./broadcast.js"
```

In `runDailyReset()`, after `console.log(...)`:
```ts
broadcastQueueReset(today)
```

**Acceptance**: When `triggerManualReset()` is called, a `queue:reset` event is emitted.

---

### Task 7: Add `VITE_SOCKET_SERVER_URL` to env files

**File**: `.env.example`

Add line:
```
VITE_SOCKET_SERVER_URL=http://localhost:3001
```

**File**: `.env` (monorepo root)

Add same line (if file exists and is not gitignored from the write path).

**Acceptance**: `import.meta.env.VITE_SOCKET_SERVER_URL` resolves to `http://localhost:3001` in dev.

---

### Task 8: Create `packages/web/src/lib/socket.ts`

```ts
import { io } from "socket.io-client"

export const socket = io(import.meta.env.VITE_SOCKET_SERVER_URL as string, {
  autoConnect: true,
})
```

**Acceptance**: File exists, no type errors.

---

### Task 9: Create `packages/web/src/hooks/useRealtimeQueue.ts`

```ts
import type { RankedSong, Song } from "@music-player/shared"
import { SocketEvent } from "@music-player/shared"
import { useQueryClient } from "@tanstack/react-query"
import { useEffect, useState } from "react"
import { socket } from "../lib/socket.js"

export function useRealtimeQueue(): { isOffline: boolean } {
  const queryClient = useQueryClient()
  const [isOffline, setIsOffline] = useState(!socket.connected)

  useEffect(() => {
    function onQueueUpdated(songs: RankedSong[]): void {
      queryClient.setQueryData(["queue", "today"], songs)
    }

    function onSongAdded(_song: Song): void {
      queryClient.invalidateQueries({ queryKey: ["songs-today"] })
    }

    function onSongRemoved(_payload: { songId: string; reason: string }): void {
      queryClient.invalidateQueries({ queryKey: ["songs-today"] })
      queryClient.invalidateQueries({ queryKey: ["playlist", "today"] })
    }

    function onQueueReset(): void {
      queryClient.setQueryData(["playlist", "today"], [])
      queryClient.invalidateQueries({ queryKey: ["songs-today"] })
    }

    function onConnect(): void {
      setIsOffline(false)
      queryClient.invalidateQueries({ queryKey: ["songs-today"] })
      queryClient.invalidateQueries({ queryKey: ["playlist", "today"] })
    }

    function onDisconnect(): void {
      setIsOffline(true)
    }

    socket.on(SocketEvent.QUEUE_UPDATED, onQueueUpdated)
    socket.on(SocketEvent.SONG_ADDED, onSongAdded)
    socket.on(SocketEvent.SONG_REMOVED, onSongRemoved)
    socket.on(SocketEvent.QUEUE_RESET, onQueueReset)
    socket.on("connect", onConnect)
    socket.on("disconnect", onDisconnect)

    return () => {
      socket.off(SocketEvent.QUEUE_UPDATED, onQueueUpdated)
      socket.off(SocketEvent.SONG_ADDED, onSongAdded)
      socket.off(SocketEvent.SONG_REMOVED, onSongRemoved)
      socket.off(SocketEvent.QUEUE_RESET, onQueueReset)
      socket.off("connect", onConnect)
      socket.off("disconnect", onDisconnect)
    }
  }, [queryClient])

  return { isOffline }
}
```

**Notes on query keys**:
- The task spec says `["queue", "today"]` but existing code uses `["playlist", "today"]` and `["songs-today", filter]`.
- Use `["playlist", "today"]` for the playlist/queue (matches existing `playlist.tsx`).
- Use `["songs-today"]` prefix for voting page (matches existing `voting.tsx`).
- For `queue:updated` event → set `["playlist", "today"]` (ranked queue used by playlist page).

**Acceptance**: Hook compiles, subscribes and unsubscribes correctly on mount/unmount.

---

### Task 10: Add offline banner and integrate `useRealtimeQueue` in layout

The offline banner should be rendered globally in the `_app.tsx` layout so it appears on all protected pages.

**File**: `packages/web/src/routes/_app.tsx`

1. Import `useRealtimeQueue`
2. Call `const { isOffline } = useRealtimeQueue()` in the layout component
3. Render a fixed top banner when `isOffline`:

```tsx
{isOffline && (
  <div className="fixed top-0 left-0 right-0 z-50 flex items-center justify-center gap-2 bg-yellow-accent px-4 py-2">
    <span className="text-sm font-semibold text-page-bg">
      You're offline — reconnecting...
    </span>
  </div>
)}
```

4. Pass `isOffline` down to child routes that have action buttons (or use React context).

**Note**: The task says "Disable vote + add-song buttons while offline." For now, pass `isOffline` via route context or a React context. The simplest approach: expose it via a context provider. But given existing patterns (route context via `_app.tsx`'s `beforeLoad`), consider passing it as part of `routeContext` or just using a module-level signal.

**Simplest approach**: Add `isOffline` to the app's route context by creating a React context in `_app.tsx`:

```tsx
// Simple approach: render banner in _app layout, use context for buttons
export const OfflineContext = createContext(false)

function AppLayout() {
  const { isOffline } = useRealtimeQueue()
  // ...
  return (
    <OfflineContext.Provider value={isOffline}>
      {isOffline && <OfflineBanner />}
      {/* rest of layout */}
    </OfflineContext.Provider>
  )
}
```

Then in `voting.tsx` and `add.tsx`, use `useContext(OfflineContext)` to disable buttons.

**Acceptance**: Banner appears when WebSocket disconnects, disappears on reconnect.

---

### Task 11: Update staleTime on queue-related queries

Per the task: `staleTime: Infinity` means the initial page load still fetches via HTTP, but Socket.IO becomes the sole updater after that.

**File**: `packages/web/src/routes/_app/playlist.tsx`

Change:
```ts
staleTime: 10_000,
refetchInterval: PLAYLIST_POLL_INTERVAL_MS,
```
To:
```ts
staleTime: Number.POSITIVE_INFINITY,
```
Remove `refetchInterval`.

**File**: `packages/web/src/routes/_app/voting.tsx`

Change:
```ts
staleTime: 30_000,
```
To:
```ts
staleTime: Number.POSITIVE_INFINITY,
```

**Acceptance**: No polling in Network tab after initial load. Data only updates when Socket.IO events arrive.

---

### Task 12: Final verification

1. `pnpm -r typecheck` — no type errors
2. `pnpm -r lint` — no lint errors
3. Manual smoke test:
   - Open two tabs
   - Vote in tab 1 → vote count updates in tab 2
   - Add song in tab 1 → appears in tab 2
   - Stop server → offline banner appears
   - Restart server → banner disappears, queue resyncs

---

## Files Created

| File | Action |
|------|--------|
| `packages/shared/src/types.ts` | Modify — add `RankedSong`, `LeaderboardEntry`, `SocketEvent`, `SocketEventName`, `SocketEventMap` |
| `packages/server/src/lib/io.ts` | Create — Socket.IO Server instance |
| `packages/server/src/index.ts` | Modify — import `io`, attach Bun WebSocket handler |
| `packages/server/src/lib/broadcast.ts` | Create — broadcast helpers + `getRankedSongs()` |
| `packages/server/src/routes/internal.ts` | Modify — add broadcast calls after DB writes |
| `packages/server/src/lib/reset-scheduler.ts` | Modify — call `broadcastQueueReset` after archive |
| `.env.example` | Modify — add `VITE_SOCKET_SERVER_URL` |
| `.env` | Modify — add `VITE_SOCKET_SERVER_URL` |
| `packages/web/src/lib/socket.ts` | Create — socket.io-client singleton |
| `packages/web/src/hooks/useRealtimeQueue.ts` | Create — realtime event subscriptions |
| `packages/web/src/routes/_app.tsx` | Modify — integrate hook, render offline banner, OfflineContext |
| `packages/web/src/routes/_app/playlist.tsx` | Modify — set `staleTime: Infinity`, remove polling |
| `packages/web/src/routes/_app/voting.tsx` | Modify — set `staleTime: Infinity` |

## Files NOT Created

| File | Reason |
|------|--------|
| `packages/shared/src/index.ts` | Already `export * from "./types.js"` — no change needed |

---

## Dependency Order

```
Task 1 (shared types)
  → Task 2 (install packages)
    → Task 3 (server io.ts + index.ts)
      → Task 4 (broadcast.ts)
        → Task 5 (wire routes)
        → Task 6 (wire reset job)
    → Task 7 (env vars)
      → Task 8 (web socket.ts)
        → Task 9 (useRealtimeQueue hook)
          → Task 10 (offline banner in _app.tsx)
    → Task 11 (staleTime updates) [can be done after Task 9]
  → Task 12 (verification)
```

Tasks 5 and 6 can be done in parallel. Tasks 7–11 can proceed in parallel with Tasks 3–6 once packages are installed.

---

## Acceptance Criteria (from spec)

- [ ] Voting on a song updates vote count + queue rank for all open browser tabs simultaneously
- [ ] Adding a song appends it to the queue in all open tabs without page refresh
- [ ] Flagging a song past the threshold removes it from the queue in all open tabs
- [ ] Midnight reset clears the queue in all open tabs and shows "Add your songs for today"
- [ ] Disconnecting from Socket.IO shows an offline banner and disables action buttons
- [ ] Reconnecting hides the banner and resyncs the queue

---

## Risk Notes

- **Circular import risk**: `broadcast.ts` → `io.ts` → (nothing), `index.ts` → `io.ts`. No circularity if `io` is in its own module. Avoided by extracting to `lib/io.ts`.
- **Bun WebSocket compatibility**: `@socket.io/bun-engine` is the official adapter for Bun. Verify version compatibility with installed Bun version.
- **SSR compatibility**: `packages/web` uses TanStack Start with SSR. The `socket.ts` module must not run on the server. Use a lazy import or guard with `typeof window !== "undefined"` if SSR issues arise. The `useRealtimeQueue` hook only runs client-side (inside `useEffect`), so this should be fine.
- **`queue:updated` query key mismatch**: The task spec uses `["queue", "today"]` but existing code uses `["playlist", "today"]`. Plan uses `["playlist", "today"]` to match existing code.
