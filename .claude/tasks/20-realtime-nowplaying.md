# Task 20 — Realtime Now Playing (Phase 3)

## Goal

Broadcast `nowplaying:changed` whenever the current track advances so all connected clients update the "Now Playing" display simultaneously.

## Depends On

- `11-realtime-setup.md` — Socket.IO server and client hook must be in place
- `19-slack-bot-notifications.md` — the "Now Playing" trigger (track advance) must be implemented; both the Slack notification and Socket.IO broadcast fire from the same event

## Scope

### 1. Server — emit when track advances

The track-advance trigger (wherever it lives — likely the playlist/player service) should:
1. Emit Slack "Now Playing" notification (task 19)
2. Call `broadcastNowPlayingChanged(song: Song | null)` from `lib/broadcast.ts`

Add to `packages/server/src/lib/broadcast.ts`:
```ts
export const broadcastNowPlayingChanged = (song: Song | null) =>
  io.emit(SocketEvent.NOWPLAYING_CHANGED, song)
```

Emit `null` when the queue is empty (no song playing).

### 2. Client — consume `nowplaying:changed`

In `useRealtimeQueue` hook (or a separate `useRealtimeNowPlaying` hook):
- Subscribe to `SocketEvent.NOWPLAYING_CHANGED`
- Push into query cache: `queryClient.setQueryData(["nowplaying"], song)`

The "Now Playing" section in the dashboard (task 10) reads from `["nowplaying"]` query key.

## Acceptance Criteria

- [ ] When the current song ends and the next begins, all open browser tabs update "Now Playing" simultaneously without refresh
- [ ] When the queue is empty, all tabs show an empty/idle now-playing state
- [ ] `nowplaying:changed` fires at the same time as the Slack "Now Playing" notification

## Notes

- This task is deliberately thin — the track-advance mechanism itself is owned by task 19 (Slack bot notifications). This task only adds the Socket.IO broadcast call alongside the existing Slack notification call.
- `nowplaying:changed` payload is the full `Song` object (same shape as queue items) or `null`
