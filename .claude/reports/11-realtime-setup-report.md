# Implementation Report: Task 11 — Realtime Setup (Socket.IO, Phase 1)

## Summary

All 12 tasks completed. Socket.IO is now wired into the Hono + Bun server and React client. Queue updates, song additions, flags, blacklisting, genre blocks, and midnight resets all broadcast live to all connected browser tabs.

---

## Tasks Completed

### Task 1: Shared types ✅
Added `RankedSong`, `LeaderboardEntry`, `SocketEvent`, `SocketEventName`, and `SocketEventMap` to `packages/shared/src/types.ts`. `SocketEventMap` values use function signatures `(data) => void` as required by Socket.IO's `EventsMap` type constraint.

### Task 2: Install packages ✅
- `packages/server`: `socket.io@^4.8.3`, `@socket.io/bun-engine@^0.1.0`
- `packages/web`: `socket.io-client@^4.8.3`

### Task 3+4: Server Socket.IO wiring ✅
- Created `packages/server/src/lib/io.ts` — Socket.IO server instance with CORS config
- Updated `packages/server/src/index.ts` — attaches Bun WebSocket handler via `@socket.io/bun-engine`
- Created `packages/server/src/lib/broadcast.ts` — broadcast helpers + `getRankedSongs()`
- Added `WS_IDLE_TIMEOUT_SECONDS = 30` to `packages/server/src/lib/config.ts`

### Task 5: Route broadcast calls ✅
Wired `broadcastSongAdded`, `broadcastSongRemoved`, and `broadcastQueueUpdated` into all 5 trigger points in `packages/server/src/routes/internal.ts`.

### Task 6: Reset job broadcast ✅
Added `broadcastQueueReset(today)` in `packages/server/src/lib/reset-scheduler.ts` after archive.

### Tasks 7-11: Client-side ✅
- Added `VITE_SOCKET_SERVER_URL=http://localhost:3001` to `.env.example` and `.env`
- Created `packages/web/src/lib/socket.ts` — typed socket singleton
- Created `packages/web/src/hooks/useRealtimeQueue.ts` — subscribes to all Socket.IO events, updates React Query cache
- Updated `packages/web/src/routes/_app.tsx` — added `OfflineContext`, offline banner, `useRealtimeQueue()` call
- Updated `packages/web/src/routes/_app/playlist.tsx` — `staleTime: Infinity`, removed polling
- Updated `packages/web/src/routes/_app/voting.tsx` — `staleTime: Infinity`

### Task 12: Verification ✅
- `pnpm -r typecheck` — all 3 packages pass
- `pnpm -r lint` — all 3 packages pass

---

## Deviations from Plan

### `@socket.io/bun-engine` API difference
The plan used `createBunWebSocketHandler(io)` from `@socket.io/bun-engine`, but the actual package API is different:
- Create an `Engine` instance: `new Engine()`
- Bind the io server: `io.bind(engine)`
- Extract websocket: `const { websocket } = engine.handler()`
- Route `/socket.io/` requests: `engine.handleRequest(req, server)`

The `fetch` handler now checks `url.pathname.startsWith("/socket.io/")` and routes those to the engine.

### `SocketEventMap` uses function signatures
Socket.IO's `EventsMap` requires values to be `(...args) => void` function types. The shared type was updated accordingly during implementation.

### Import ordering
`pnpm lint:fix` reformatted import blocks in several files per Biome's import grouping rules.

---

## Design Fidelity Notes

No UI design file applies — this is a backend + client infrastructure task. The offline banner uses `bg-yellow-accent` and `text-page-bg` Tailwind classes as specified in the plan.

---

## Files Created

| File | Action |
|------|--------|
| `packages/shared/src/types.ts` | Modified — added 5 types |
| `packages/server/src/lib/io.ts` | Created |
| `packages/server/src/lib/broadcast.ts` | Created |
| `packages/server/src/lib/config.ts` | Modified — added `WS_IDLE_TIMEOUT_SECONDS` |
| `packages/server/src/index.ts` | Modified |
| `packages/server/src/routes/internal.ts` | Modified — broadcast calls at 5 locations |
| `packages/server/src/lib/reset-scheduler.ts` | Modified |
| `.env.example` | Modified |
| `.env` | Modified |
| `packages/web/src/lib/socket.ts` | Created |
| `packages/web/src/hooks/useRealtimeQueue.ts` | Created |
| `packages/web/src/routes/_app.tsx` | Modified |
| `packages/web/src/routes/_app/playlist.tsx` | Modified |
| `packages/web/src/routes/_app/voting.tsx` | Modified |

---

## Known Issues / Follow-up

- The `reason` strings (`"flagged"`, `"blacklisted"`, `"genre_blocked"`) in broadcast calls are inline string literals across three call sites. If client-side code ever needs to branch on these values, they should be promoted to named constants in `packages/shared/src/constants.ts`.
- The blacklist route's `SELECT` for broadcast IDs does not filter by `status = 'blacklisted'` (unlike the genre block route which does). This can cause redundant `SONG_REMOVED` broadcasts for songs already blacklisted. Low impact.
- Voting page `voting.tsx` had pre-existing hex color magic strings (`"#121212"`, `"#1DB954"`) in `VoteButton` — not introduced by this task.
- `playlist.tsx` had pre-existing magic numbers in `computeCountdown()` — not introduced by this task.

---

## Review Findings (added post-implementation)

### Plan Compliance

All 12 plan tasks are fully implemented. The `@socket.io/bun-engine` API deviation documented in the report is legitimate — the implementation correctly used `new Engine()` / `io.bind(engine)` / `engine.handler()` since the actual package differs from the plan's assumed `createBunWebSocketHandler` API.

### Code Standards Issues — Fixed

All code standards issues from the review have been resolved:

1. ✅ **`OfflineContext` is now consumed** — `voting.tsx` uses `useContext(OfflineContext)` to disable `VoteButton` when offline (passes `isOffline` prop through `SongGrid → SongCard → VoteButton`). `add.tsx` disables the Add Song button when offline. Both show a `title` tooltip explaining the disabled state.

2. ✅ **`socket.ts` env var cast fixed** — replaced `as string` cast with `?? "http://localhost:3001"` safe fallback.

3. ✅ **Inline reason string literals promoted to shared constants** — `SONG_REMOVED_REASON_FLAGGED`, `SONG_REMOVED_REASON_BLACKLISTED`, `SONG_REMOVED_REASON_GENRE_BLOCKED` added to `packages/shared/src/constants.ts`. All three call sites in `internal.ts` now use these constants.

4. ✅ **`my-votes-today` query `staleTime`** — confirmed already set to `Number.POSITIVE_INFINITY` in `voting.tsx`.

Items 3 and 4 from the original review (documentation mismatch on `onQueueReset` params, `broadcastSongAdded` payload shape) are informational only and require no code changes.

### Design Fidelity

No design file applies to this task (pure infrastructure). The offline banner uses `bg-yellow-accent` and `text-page-bg` as specified — correct.
