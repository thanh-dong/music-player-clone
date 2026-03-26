# Task 33 — yt-dlp Audio Streaming Player

**Phase:** Infrastructure / Player Rewrite
**Depends on:** 26 (youtube-video-player), 11 (realtime-setup), 28 (auto-advance)
**Blocks:** —

---

## Goal

Replace the `react-youtube` iframe-based player with a custom audio streaming player powered by **yt-dlp** and **FFmpeg**. The current YouTube IFrame embed fails silently for videos that block embedding (HTTP 403), leaving users with a broken player experience. The new system extracts direct audio stream URLs from YouTube via yt-dlp on the server, transcodes to Ogg Opus via FFmpeg, and streams binary audio chunks to all connected browsers through the existing Socket.IO infrastructure. The browser plays audio using the Web Audio API with `ogg-opus-decoder`, displaying a static thumbnail with custom playback controls.

---

## Motivation

- **Embedding-blocked videos:** Many YouTube videos disable iframe embedding. The current `react-youtube` player shows a black screen or error for these, with no way to play them. yt-dlp can extract direct CDN URLs regardless of embedding restrictions.
- **Full playback control:** Custom player enables precise progress tracking, buffer management, and error recovery impossible with the iframe sandbox.
- **Consistent experience:** Every video plays the same way — no more "this video is unavailable" surprises.

---

## Architecture

```
┌─────────────────┐   Socket.IO binary    ┌───────────────────────┐
│   Browser        │ ◄── audio:chunk ─────│  Bun/Hono Server      │
│   (React)        │                      │  (port 3001)          │
│                  │   Socket.IO JSON     │                       │
│  ogg-opus-decoder│ ◄── audio:ready ────│  StreamSessionManager │
│  Web Audio API   │ ◄── audio:finished ─│       │                │
│  Custom Controls │ ◄── audio:error ────│       ▼                │
│                  │                      │  Bun.spawn(yt-dlp)    │
│                  │                      │       │ --get-url      │
│                  │                      │       ▼                │
│                  │                      │  Bun.spawn(FFmpeg)     │
│                  │                      │       │ stdout pipe    │
│                  │                      │       ▼                │
│                  │                      │  YouTube CDN (fetch)   │
└─────────────────┘                      └───────────────────────┘
```

### Data Flow

1. Server's auto-advance logic triggers a new "now playing" song (existing flow)
2. `StreamSessionManager` receives the `youtube_id`
3. Spawns `yt-dlp --get-url -f bestaudio` to extract direct CDN audio URL
4. Spawns `FFmpeg` reading from CDN URL, outputting Ogg Opus 48kHz stereo 128kbps to stdout
5. Reads FFmpeg stdout in chunks, broadcasts via Socket.IO `audio:chunk` (binary) to all clients
6. Browser receives chunks, decodes via `ogg-opus-decoder`, schedules on Web Audio API
7. On song end, FFmpeg process exits, server broadcasts `audio:finished`, auto-advance picks next song

### Key Constraints

- **IP binding:** YouTube CDN URLs are bound to the server's IP. The server MUST proxy the stream; cannot send URLs to browser.
- **URL expiration:** CDN URLs expire in ~6 hours. Re-extract on 403 or premature ending.
- **Single session:** Only one song plays at a time (matching current behavior — all users hear the same song).
- **System dependencies:** `yt-dlp` and `ffmpeg` must be installed as system binaries on the server machine.

---

## System Dependencies

### Required Binaries

| Binary | Minimum Version | Purpose |
|--------|----------------|---------|
| `yt-dlp` | 2025.11.12+ | YouTube stream URL extraction |
| `ffmpeg` | 5.0+ | Audio transcoding (CDN → Ogg Opus) |
| `deno` OR `node` OR `bun` | Deno 2.0+ / Node 20+ / Bun 1.0.31+ | JS runtime for yt-dlp YouTube signature resolution |

### Environment Variables (New)

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `YT_DLP_PATH` | No | `yt-dlp` (from PATH) | Path to yt-dlp binary |
| `FFMPEG_PATH` | No | `ffmpeg` (from PATH) | Path to ffmpeg binary |
| `AUDIO_STREAM_BITRATE` | No | `128000` | Opus encoding bitrate in bps |
| `AUDIO_BUFFER_PREBUFFER_MS` | No | `500` | Milliseconds of audio to buffer before playback starts |

---

## Server Changes (packages/server)

### New Files

#### `packages/server/src/lib/yt-dlp.ts`
- `extractAudioUrl(youtubeId: string): Promise<string>` — spawns `yt-dlp --get-url -f bestaudio/best --no-playlist --no-warnings --socket-timeout 10 https://www.youtube.com/watch?v={id}`, returns trimmed stdout
- `extractMetadata(youtubeId: string): Promise<YtDlpMetadata>` — spawns `yt-dlp -j --skip-download`, returns parsed JSON with title, duration, thumbnail
- Error handling: timeout (15s), stderr capture, retry with format fallback (`bestaudio` → `best` → no format flag)
- Uses `Bun.spawn()` with `stdout: 'pipe'`, `stderr: 'pipe'`

#### `packages/server/src/lib/ffmpeg-pipeline.ts`
- `createFfmpegPipeline(streamUrl: string): FfmpegPipeline` — spawns FFmpeg subprocess
- FFmpeg args (based on Natashi's proven configuration):
  ```
  ffmpeg -re -reconnect 1 -reconnect_streamed 1 -reconnect_on_network_error 1
    -reconnect_on_http_error 4xx,5xx -reconnect_delay_max 5
    -user_agent "Mozilla/5.0 ..." -referer "https://www.youtube.com/"
    -i {streamUrl}
    -af volume=1.00 -ar 48000 -ac 2
    -c:a libopus -b:a 128000 -vbr on -compression_level 10
    -frame_duration 20 -application audio
    -f ogg -page_duration 20000 -flush_packets 1
    pipe:1
  ```
- Returns `{ process: Subprocess, stdout: ReadableStream, kill(): void }`
- Captures stderr for logging (not blocking)
- `-re` flag for real-time output (prevents buffer overflow on long songs)

#### `packages/server/src/lib/stream-session.ts`
- `StreamSessionManager` class (singleton)
- State: `currentSession: { youtubeId, ffmpegPipeline, startedAt, bytesStreamed } | null`
- Methods:
  - `play(youtubeId: string): Promise<void>` — stop current, extract URL, start FFmpeg, begin broadcasting
  - `stop(): void` — kill FFmpeg process, broadcast `audio:finished`
  - `isPlaying(): boolean`
  - `getCurrentInfo(): StreamInfo | null`
- Auto-retry: if FFmpeg exits prematurely (exitCode !== 0 and < expected duration), re-extract URL and restart from approximate position (up to 3 retries)
- URL refresh: on HTTP 403 from FFmpeg stderr, re-extract URL and restart

### Modified Files

#### `packages/server/src/lib/broadcast.ts`
- Add `broadcastAudioChunk(chunk: Buffer): void` — emits `audio:chunk` as binary to all connected clients
- Add `broadcastAudioReady(info: AudioStreamInfo): void` — emits `audio:ready` with song metadata
- Add `broadcastAudioFinished(): void` — emits `audio:finished`
- Add `broadcastAudioError(message: string): void` — emits `audio:error`

#### `packages/server/src/routes/internal.ts`
- Modify `POST /internal/playlist/now-playing` response handler: after determining the now-playing song, trigger `StreamSessionManager.play(youtube_id)` if song changed
- Modify `POST /internal/playlist/mark-played`: trigger `StreamSessionManager.stop()` then auto-advance
- Modify `POST /internal/playlist/skip-replay`: same as mark-played

#### `packages/server/src/index.ts` (or server setup)
- Initialize `StreamSessionManager` singleton on server start
- Wire Socket.IO instance to session manager for broadcasting

---

## Client Changes (packages/web)

### New Dependencies

| Package | Purpose |
|---------|---------|
| `ogg-opus-decoder` | Decode Ogg Opus binary chunks to Float32 PCM for Web Audio API |

### New Files

#### `packages/web/src/hooks/useAudioStream.ts`
- Listens to Socket.IO events: `audio:chunk`, `audio:ready`, `audio:finished`, `audio:error`
- `audio:chunk` handler: receives binary ArrayBuffer, pushes to decode queue
- Returns: `{ isPlaying, isBuffering, progress, duration, error }`
- Manages prebuffer state (wait for `AUDIO_BUFFER_PREBUFFER_MS` before starting)

#### `packages/web/src/hooks/useAudioPlayer.ts`
- Creates `AudioContext` (48kHz), `GainNode` for volume
- Initializes `OggOpusDecoder` from `ogg-opus-decoder`
- `playChunk(data: ArrayBuffer)`: decode Ogg Opus → create AudioBuffer → schedule via AudioBufferSourceNode
- Buffer management:
  - Prebuffer: 500ms before first playback
  - Scheduled ahead: 400-600ms target
  - Max buffer: 2s (drop oldest on overflow)
- Volume control via `GainNode.gain.setTargetAtTime()`
- Progress tracking: emit current playback time every 250ms
- `stop()`: disconnect all nodes, clear buffers
- `reset()`: full cleanup for new song

#### `packages/web/src/components/AudioPlayer.tsx`
- Props: `song: NowPlaying` (existing type)
- Displays:
  - Song thumbnail (full-width, aspect-video like current player)
  - Song title and artist overlay (bottom gradient)
  - Progress bar (current time / total duration)
  - Volume control slider
  - Buffering indicator (spinner overlay while prebuffering)
  - Mute/unmute button
- Uses `useAudioStream` + `useAudioPlayer` hooks
- Styling: matches existing `YoutubePlayer` container dimensions (aspect-video, rounded-xl, overflow-hidden)

### Modified Files

#### `packages/web/src/routes/_app/index.tsx` (Dashboard)
- Replace `<YoutubePlayer>` with `<AudioPlayer>`
- Remove `onEnded` and `onVideoError` callbacks (handled by server-side auto-advance now)
- Keep existing NowPlayingPanel layout

#### `packages/web/src/hooks/useRealtimeQueue.ts`
- Add listeners for new audio events: `audio:ready`, `audio:finished`, `audio:error`
- On `audio:finished`: invalidate `now-playing` query (triggers next song)

---

## Shared Changes (packages/shared)

### Modified Files

#### `packages/shared/src/types.ts`
- Add new Socket.IO event constants:
  ```typescript
  export const SocketEvent = {
    // ... existing events
    AUDIO_CHUNK: "audio:chunk",
    AUDIO_READY: "audio:ready",
    AUDIO_FINISHED: "audio:finished",
    AUDIO_ERROR: "audio:error",
  } as const;
  ```
- Add types:
  ```typescript
  export interface AudioStreamInfo {
    youtubeId: string;
    title: string;
    thumbnailUrl: string;
    durationSeconds: number | null;
  }
  ```

#### `packages/shared/src/constants.ts`
- Add audio streaming constants:
  ```typescript
  export const AUDIO_STREAM_SAMPLE_RATE = 48000;
  export const AUDIO_STREAM_CHANNELS = 2;
  export const AUDIO_STREAM_BITRATE = 128000;
  export const AUDIO_PREBUFFER_MS = 500;
  export const AUDIO_MAX_BUFFER_MS = 2000;
  export const AUDIO_SCHEDULED_AHEAD_MS = 500;
  export const YT_DLP_TIMEOUT_MS = 15000;
  export const FFMPEG_MAX_RETRIES = 3;
  ```

---

## Environment Setup

Add to `.env.example`:
```bash
# Audio Streaming (optional - defaults shown)
# YT_DLP_PATH=yt-dlp
# FFMPEG_PATH=ffmpeg
# AUDIO_STREAM_BITRATE=128000
```

---

## Acceptance Criteria

- [ ] `yt-dlp` binary integration works — can extract audio URLs for any YouTube video
- [ ] `FFmpeg` pipeline starts and outputs Ogg Opus audio chunks to stdout
- [ ] Server broadcasts audio chunks via Socket.IO binary events to all connected clients
- [ ] Browser receives chunks, decodes via `ogg-opus-decoder`, plays via Web Audio API
- [ ] Prebuffering works — 500ms buffer before playback starts, buffering indicator shown
- [ ] Previously embedding-blocked videos now play successfully
- [ ] Song auto-advance works — when audio finishes, next song starts automatically
- [ ] Volume control works in the custom player
- [ ] Progress bar shows current time / total duration
- [ ] Thumbnail displayed in player area (replacing video iframe)
- [ ] Graceful error handling — if yt-dlp fails, show error state (not silent black screen)
- [ ] URL expiration retry — if FFmpeg gets 403, re-extract URL and restart
- [ ] Server kills FFmpeg process cleanly on song change / skip / server shutdown
- [ ] No TypeScript errors (`pnpm -r typecheck` passes)
- [ ] No lint errors (`pnpm lint` passes)
- [ ] `react-youtube` dependency can be removed from `@music-player/web`

---

## Risk Mitigation

| Risk | Mitigation |
|------|------------|
| yt-dlp extraction slow (2-5s cold start) | Show "Loading..." state with thumbnail while extracting; prebuffer hides latency |
| YouTube changes break yt-dlp | Keep yt-dlp updated via system package manager; extraction errors show user-friendly message |
| FFmpeg process leak | Kill on song change, server shutdown (SIGTERM handler), and timeout after song duration + 30s |
| Browser Web Audio API issues | Fallback: if AudioContext fails to initialize, show "Audio playback not supported" message |
| High server bandwidth | Audio-only at 128kbps = ~1MB/min; for a team app with one stream this is negligible |

---

## Out of Scope

- Video streaming (audio-only by design)
- Seek/scrub functionality (would require FFmpeg restart from position — future enhancement)
- Per-user volume persistence (future enhancement)
- Multiple concurrent streams (one song for all users, matching current architecture)
- YouTube cookie/authentication support (can be added later if needed)
- PO token automation (manual setup if needed)
