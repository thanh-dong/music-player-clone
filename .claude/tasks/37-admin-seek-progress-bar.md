# Task 37 — Admin Seek Progress Bar

**Phase:** 5 — Playback Controls
**Depends on:** 33 (yt-dlp-audio-streaming)
**Branch:** `feat/37-admin-seek-progress-bar`

---

## Goal

Allow admins to seek (scrub) through the currently playing song via an interactive progress bar. When an admin seeks, the server restarts the FFmpeg stream at the new position and broadcasts the change to all connected listeners. Regular users see a read-only progress bar (unchanged from current behavior). Seeking is supported both during playback and while paused.

---

## UI: Now Playing Bar (`NowPlayingBar.tsx`)

### SeekProgressBar Component (extracted from NowPlayingBar)

**Admin view (interactive):**
- Progress bar height increases from `h-1` to `h-2` for better click target
- Cursor changes to `pointer` on hover
- Hover indicator: vertical line at cursor position + tooltip showing timestamp (e.g., "1:30")
- Click: immediately sends seek request to server
- Drag: real-time preview of position, sends seek on mouse-up
- Loading state: pulsing/opacity change while waiting for server response
- Time display updates optimistically on seek

**Regular user view (read-only):**
- Same `h-1` bar as today, no cursor change, no click handler
- On `AUDIO_SEEKED` event: progress jumps to new position

**Props:**
```typescript
interface SeekProgressBarProps {
  progress: number;           // 0-1
  currentTime: number;        // seconds
  duration: number;           // seconds
  isAdmin: boolean;
  onSeek: (seconds: number) => void;
  isLoading: boolean;
}
```

---

## Server Routes

### `POST /internal/admin/playlist/seek`

**Input:** `{ session_id: string, seek_seconds: number }`

**Validation:**
- Admin session required (existing `adminMiddleware`)
- `seek_seconds` must be a number in range `[0, duration_seconds]`
- Song must be in `ready` or `paused` stream state (not `processing`)

**Behavior — during playback (`stream_state = "ready"`):**
1. Kill current FFmpeg process
2. Restart FFmpeg with `-ss seek_seconds` on the cached audio source
3. Update `started_at_ms = Date.now() - (seek_seconds * 1000)`
4. Broadcast `AUDIO_SEEKED` to all clients

**Behavior — while paused (`stream_state = "paused"`):**
1. Update `paused_at_seconds = seek_seconds` in memory
2. Broadcast `AUDIO_SEEKED` with `pausedAtSeconds`
3. Do NOT restart FFmpeg (will resume from new position on next Resume)

**Response:** `{ success: true }` or `{ success: false, error: string }`

**Error responses:**
- 400: Invalid seek position (out of range)
- 403: Not admin
- 409: Song in `processing` state

---

## Socket Event

### `AUDIO_SEEKED = "audio:seeked"`

**Payload:**
```typescript
interface AudioSeekedPayload {
  youtubeId: string;
  seekSeconds: number;
  startedAtMs: number;
  pausedAtSeconds?: number;  // present if seeked while paused
}
```

**Client handling:**
- Update `startedAt` reference in `useAudioStream` for correct elapsed time calculation
- If playing: reconnect to HTTP audio stream
- If paused: update displayed position, stay paused
- Invalidate now-playing query cache

---

## Web Server Function

### `seekBroadcast(seekSeconds: number)`

- Server function using `createServerFn`
- Zod input validation: `z.object({ seekSeconds: z.number().min(0) })`
- Proxies to `/admin/playlist/seek` via `forwardToServer()`
- Called from `useMutation` in `NowPlayingBar`

---

## Data Flow

```
Admin clicks progress bar at 1:30
  -> SeekProgressBar.onSeek(90)
  -> useMutation calls seekBroadcast(90)
  -> forwardToServer("/admin/playlist/seek", { seek_seconds: 90 })
  -> Server: seekAudio(90)
      -> Kill current FFmpeg process
      -> Restart FFmpeg with -ss 90
      -> Update started_at_ms = Date.now() - 90000
      -> Broadcast AUDIO_SEEKED { seekSeconds: 90, startedAtMs }
  -> All clients receive AUDIO_SEEKED
      -> useAudioStream updates startedAt reference
      -> Progress bar shows new position
      -> HTTP stream reconnects automatically
```

---

## Files to Modify

1. `packages/shared/src/types.ts` — Add `AUDIO_SEEKED` to `SocketEvent`, add `AudioSeekedPayload` type
2. `packages/server/src/lib/stream-session.ts` — Add `seekAudio(seekSeconds)` function
3. `packages/server/src/lib/broadcast.ts` — Add `broadcastAudioSeeked()` function
4. `packages/server/src/routes/internal.ts` — Add `POST /admin/playlist/seek` route
5. `packages/web/src/lib/server-functions/admin.ts` — Add `seekBroadcast()` server function
6. `packages/web/src/components/SeekProgressBar.tsx` — New component (extracted from NowPlayingBar)
7. `packages/web/src/components/NowPlayingBar.tsx` — Use SeekProgressBar, add seek mutation
8. `packages/web/src/hooks/useAudioStream.ts` — Handle `AUDIO_SEEKED` event, reconnect logic

---

## Acceptance Criteria

- [ ] Admins see an interactive (clickable/draggable) progress bar on the now-playing bar
- [ ] Regular users see the same read-only progress bar as before
- [ ] Clicking the bar sends a seek request to the server with the target position
- [ ] Server restarts FFmpeg at the seek offset and broadcasts AUDIO_SEEKED
- [ ] All connected listeners' progress bars jump to the new position
- [ ] Audio stream reconnects and plays from the new position for all listeners
- [ ] Seeking while paused updates the position without resuming playback
- [ ] After seeking while paused, Resume plays from the new position
- [ ] Hover tooltip shows the timestamp at the cursor position (admin only)
- [ ] Loading state shown on the bar while seek request is in flight
- [ ] Invalid seek positions (negative, beyond duration) are rejected with 400
- [ ] Seek during processing state is rejected with 409
- [ ] Non-admin seek attempts are rejected with 403
