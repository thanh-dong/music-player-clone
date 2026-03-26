# Karaoke Mode Design

**Date:** 2026-03-17
**Branch:** feat/karaoke
**Status:** Approved

## Overview

Karaoke mode is an opt-in video overlay feature for SilentiumFM. When an admin enables karaoke mode, all logged-in users are notified and can toggle a video overlay that streams the now-playing YouTube video in sync with the existing audio queue. The audio streaming pipeline is unchanged — karaoke users switch from the Ogg Opus audio stream to a parallel WebM video stream (which carries both video and audio).

---

## Goals

- Admin can broadcast karaoke mode on/off to all clients
- Logged-in users can individually choose to watch the video overlay
- Video stream is synced to the server's current playback position
- Existing queue, voting, leaderboard, and audio stream are unaffected for non-karaoke users

---

## Architecture

### Two parallel streams

When a song is playing and karaoke mode is active, the server runs two FFmpeg pipelines simultaneously:

| Stream | Endpoint | Format | Users |
|--------|----------|--------|-------|
| Audio (existing) | `GET /audio/stream` | Ogg Opus | All non-karaoke users |
| Video (new) | `GET /video/stream?clientId=` | Fragmented WebM (VP9 + Opus) | Karaoke users |

### State management

Karaoke mode state is **in-memory only** on the server (no DB persistence). It resets to `false` on server restart — acceptable since karaoke is a live broadcast feature.

---

## Server Changes

### yt-dlp extraction for video

`bestvideo+bestaudio` in yt-dlp with `--get-url` returns **two separate URLs** (one video stream, one audio stream). A new `extractVideoUrls()` function is needed in `yt-dlp.ts`:

```ts
// Returns [videoUrl, audioUrl]
export async function extractVideoUrls(youtubeId: string): Promise<[string, string]>
```

yt-dlp format selector caps quality at **1080p max**: `bestvideo[height<=1080]+bestaudio`. This keeps bandwidth and server CPU manageable.

FFmpeg then takes both as separate `-i` inputs:
```
ffmpeg -i <videoUrl> -i <audioUrl> -vcodec copy -acodec libopus -f webm ...
```

This avoids re-encoding the video (faster, lower CPU) while normalising audio to Opus.

### New file: `packages/server/src/lib/video-pipeline.ts`

Mirrors `ffmpeg-pipeline.ts`. Key differences:

- Calls `extractVideoUrls()` instead of `extractAudioUrl()`
- Two `-i` inputs (video + audio URLs)
- FFmpeg output flags: `-vcodec copy -acodec libopus -f webm -movflags frag_keyframe+empty_moov+default_base_moof`
- Seek support via `-ss` on both inputs
- Outputs fragmented WebM chunks
- **Prebuffer:** 5 seconds of video must be buffered before `video:ready` is emitted. Buffer size is measured by accumulated chunk duration, not byte count.

### New file: `packages/server/src/lib/video-streaming.ts`

Mirrors `audio-streaming.ts`. Responsibilities:

- Holds `karaokeMode: boolean` in-memory state
- Manages one FFmpeg video pipeline instance
- **Init segment caching:** The first WebM chunk (EBML header + SeekHead + Tracks) is the init segment. It is cached and replayed to any client that connects after the stream has started — mirrors the Ogg header page replay in `audio-clients.ts`
- Client subscriptions: same chunk-broadcast pattern as audio
- Starts when karaoke is enabled + a song is playing; stops when karaoke is disabled or song ends
- When stopped (admin disables or song ends): all active `/video/stream` client connections are closed via the client registry before the FFmpeg process is killed — prevents orphaned HTTP streaming connections
- **Error handling:** On FFmpeg non-zero exit, emit `karaoke:disabled` via Socket.IO, close all client connections, and reset `karaokeMode = false`. No automatic retry — admin must re-enable.
- Emits `video:ready` Socket.IO event (analogous to `audio:ready`) with `{ startedAt: number, seekOffset: number }` payload when prebuffer completes

### New route: `GET /video/stream?clientId=`

Added to a new file `packages/server/src/routes/video.ts` (new `videoRoutes` Hono sub-app, mounted on main `index.ts`):

- Returns 503 if karaoke mode is not active
- Sends init segment first (from cache), then subscribes client to chunk broadcast
- `Content-Type: video/webm`, `X-Accel-Buffering: no`
- Same chunked binary response pattern as `/audio/stream`

### New internal routes

New file: `packages/server/src/routes/internal/admin-karaoke.ts`

Mounted in `packages/server/src/routes/internal/index.ts` as `app.route("/admin", adminKaraokeRoutes)` — same pattern as `admin-playback.ts`.

```
POST /internal/admin/karaoke/enable   → sets karaokeMode = true, starts video pipeline, broadcasts karaoke:enabled
POST /internal/admin/karaoke/disable  → sets karaokeMode = false, stops video pipeline, broadcasts karaoke:disabled, closes all active /video/stream connections
```

Because these routes sit under `/admin/*`, they automatically inherit the `authMiddleware + adminMiddleware` chain declared in `internal/index.ts`. No additional per-route guard is needed.

**Demo mode:** Both routes reject with 403 if the triggering session has `is_demo = true`.

---

## Socket.IO Events

| Event | Direction | Payload | Description |
|-------|-----------|---------|-------------|
| `karaoke:enabled` | server → all clients | `{}` | Karaoke mode activated by admin |
| `karaoke:disabled` | server → all clients | `{}` | Karaoke mode deactivated |
| `video:ready` | server → all clients | `{ startedAt: number, seekOffset: number }` | Video prebuffer complete, stream ready to subscribe |

---

## Client Changes

### New hook: `useKaraokeMode`

`packages/web/src/hooks/useKaraokeMode.ts`

- Listens for `karaoke:enabled` / `karaoke:disabled` / `video:ready` Socket.IO events
- Tracks `karaokeMode: boolean` and `videoReady: boolean`
- Shows a toast on state change: "Karaoke mode is now ON! 🎤" / "Karaoke mode ended"
- Exposes `{ karaokeMode, videoReady }` to consuming components

### New component: `KaraokeOverlay`

`packages/web/src/components/KaraokeOverlay.tsx`

**Layout:** Floating panel (not full-screen). Large centered modal at ~80% viewport width, 16:9 aspect ratio, dark semi-transparent backdrop blur behind it. `NowPlayingBar` remains visible at the bottom — user retains access to progress, controls, and skip. Close button in top-right corner.

- `<video>` element fills the 16:9 panel
- Uses `MediaSource` + `SourceBuffer` to consume WebM chunks from `/video/stream?clientId=`
- **Init segment:** Server sends init segment first; client appends to `SourceBuffer` to initialise before any media chunks arrive. Late joiners receive the cached init segment automatically.
- **Sync:** On mount, reads `seekOffset` from the `video:ready` event (or requests current position from server state). Since `MediaSource` is append-only and cannot seek backwards in a live stream, the client receives chunks from the server's current position. The `startedAt` timestamp is used for progress bar display only — not for seeking.
- On mount: pauses/mutes the Ogg audio player via a ref/callback passed as prop
- On unmount: resumes Ogg audio, closes `/video/stream` connection
- Shows loading spinner while `SourceBuffer` fills initial buffer
- Close button (top-right corner)

### `NowPlayingBar` additions

`NowPlayingBar` receives all controls as explicit props. The following props are added:

```ts
// New props added to NowPlayingBarProps
karaokeMode: boolean;
videoReady: boolean;
onEnableKaraoke: () => void;   // admin only
onDisableKaraoke: () => void;  // admin only
```

These are threaded from the parent (`_app.tsx`) where `useKaraokeMode()` is called and the `enableKaraokeMode` / `disableKaraokeMode` server functions are invoked.

**Admin control:** "Karaoke" toggle button placed next to broadcast controls (Play/Next/Stop). Visible only when `isAdmin === true` and not in demo mode.

**User button:** "Watch video" button, visible when `karaokeMode === true && videoReady === true && isLoggedIn && song !== null`. Clicking opens `KaraokeOverlay`.

### New server functions

`packages/web/src/server-fns/karaoke.ts`

- `enableKaraokeMode()` — calls `POST /internal/admin/karaoke/enable` via `forwardToServer()`
- `disableKaraokeMode()` — calls `POST /internal/admin/karaoke/disable` via `forwardToServer()`

Both use Zod input validators (empty object `{}`) following the existing server function pattern.

---

## Data Flow

```
Admin clicks "Karaoke ON"
  → enableKaraokeMode() server fn
  → POST /internal/admin/karaoke/enable
  → server: karaokeMode = true, start video FFmpeg pipeline
  → FFmpeg prebuffers video chunks + caches init segment
  → server broadcasts karaoke:enabled (button appears on all clients)
  → prebuffer complete → server broadcasts video:ready { startedAt, seekOffset }

Logged-in user sees "Watch video" button (karaokeMode && videoReady && song)
  → User clicks "Watch video"
  → KaraokeOverlay mounts
  → Ogg audio muted/paused
  → GET /video/stream?clientId=...
  → Server sends init segment → client initialises SourceBuffer
  → Server streams WebM chunks → client appends to SourceBuffer
  → <video> plays from current server position

User closes overlay (X button)
  → KaraokeOverlay unmounts
  → /video/stream connection closed
  → Ogg audio resumes

Admin clicks "Karaoke OFF"
  → disableKaraokeMode() server fn
  → POST /internal/admin/karaoke/disable
  → server: karaokeMode = false, stop video FFmpeg pipeline
  → broadcasts karaoke:disabled
  → all KaraokeOverlay instances close (via useKaraokeMode hook)
  → Ogg audio resumes for all users
```

---

## What Does Not Change

- Queue, voting, leaderboard, history — untouched
- Existing audio stream and Ogg Opus pipeline — untouched
- All existing Socket.IO events — untouched
- Seek/position tracking — video pipeline uses same `-ss` seek logic

---

## Route Restrictions

Karaoke mode is **not available on the `/radio` route**. The "Watch video" button and `KaraokeOverlay` are only rendered inside the main app layout (`_app.tsx`). The `/radio` route does not receive `useKaraokeMode` and never shows the video overlay.

---

## Demo Mode

Karaoke mode is not available in demo sessions:
- Admin karaoke toggle button is hidden when `isDemo === true` on the client
- `/internal/admin/karaoke/enable` and `/internal/admin/karaoke/disable` return 403 if session `is_demo = true` on the server

---

## Out of Scope

- Karaoke lyrics overlay (subtitle/SRT parsing)
- Per-song karaoke enable (it's a global mode)
- Mobile-specific video layout optimizations
- Karaoke mode persisting across server restarts
- Automatic retry when video pipeline errors (admin must re-enable)
