# c3-202: Audio Player

> Part of [C3-2: Web App](../README.md)

## Overview

| Aspect | Value |
|--------|-------|
| **Code Location** | `packages/web/src/hooks/useAudioPlayer.ts`, `useAudioStream.ts`, `src/components/NowPlayingBar.tsx`, `AudioPlayer.tsx`, `SeekProgressBar.tsx` |
| **Decoder** | ogg-opus-decoder (~1.5MB, lazy-loaded) |
| **API** | Web Audio API (AudioContext, AudioBufferSourceNode) |

Client-side audio playback: consumes server's HTTP chunked Ogg Opus stream (see [c3-104](../../c3-1-server/c3-104-audio-pipeline/README.md) for server-side pipeline), decodes via ogg-opus-decoder, and schedules buffers for gapless playback.

## Component Diagram

```mermaid
flowchart TB
    subgraph c3_202["c3-202: Audio Player"]
        STREAM_HOOK["useAudioStream\n(HTTP fetch + state)"]
        PLAYER_HOOK["useAudioPlayer\n(Web Audio API)"]
        NOW_PLAYING["NowPlayingBar\n(fixed bottom bar)"]
        SEEK_BAR["SeekProgressBar\n(admin seek control)"]
        AUTOSTART["audio-autostart.ts\n(cross-component signal)"]
    end

    API["C3-1: API Server"]
    SOCKET["c3-203 Real-Time State"]

    STREAM_HOOK -->|"GET /audio/stream"| API
    SOCKET -->|"audio:ready, paused, seeked"| STREAM_HOOK
    STREAM_HOOK -->|"Ogg chunks"| PLAYER_HOOK
    PLAYER_HOOK -->|"AudioContext"| SPEAKER["Browser Audio"]
    NOW_PLAYING --> STREAM_HOOK
    NOW_PLAYING --> PLAYER_HOOK
    NOW_PLAYING --> SEEK_BAR
```

## useAudioPlayer Hook

Low-level Web Audio API decoding and scheduling:

| Feature | Detail |
|---------|--------|
| Lazy decode | OggOpusDecoder loaded via dynamic import |
| Buffer queue | Max `AUDIO_MAX_BUFFER_MS` (5000ms), drops oldest when exceeded |
| Schedule ahead | `AUDIO_SCHEDULED_AHEAD_MS` (1500ms) always queued ahead of currentTime |
| Startup buffer | Wait for `AUDIO_CLIENT_START_BUFFER_MS` (500ms) decoded audio before playback |
| Fade-in | 200ms gain ramp via `setTargetAtTime()` on start |
| Scheduling interval | 100ms periodic check to keep buffer filled |
| Activation | Requires user gesture (`activate()`) for AudioContext |
| Generation tracking | `streamGenerationRef` incremented on `stop()` — drops chunks from old stream |

### API

```typescript
{
  playChunk(data: Uint8Array): void,   // Feed Ogg chunk → decode → queue
  stop(): void,                         // Clear all buffers, reset decoder
  setVolume(volume: 0-1): void,        // GainNode control with smooth ramping
  activate(): void,                     // User gesture required for AudioContext
  state: { isPlaying, isBuffering }
}
```

## useAudioStream Hook

Stream lifecycle and Socket.IO event coordination:

### State Machine

```
idle → buffering → playing → (paused | finished)
error (can occur from any state)
```

### Socket.IO Events Handled

| Event | Action |
|-------|--------|
| `audio:ready` | Update streamInfo, connect HTTP stream if listening |
| `audio:paused` | Save position, stop stream |
| `audio:seeked` | Restart stream from new position |
| `audio:finished` | Stop playback, invalidate playback token |
| `audio:error` | Error state |

### Playback Token Invalidation

`playbackTokenRef` incremented on: song change, seek, pause, error. Each HTTP chunk is checked against the token — stale chunks are dropped. Prevents decoder corruption during stream transitions.

### Progress Tracking

Interval every 250ms: `elapsed = (Date.now() - startedAt) / 1000 + AUDIO_PROGRESS_OFFSET_S`. The 2-second offset compensates for server-side pipeline latency (prebuffer + encoding delay).

### Late-Join Support

New clients receive `audio:ready` on Socket.IO connect with `startedAt` timestamp. The server replays Ogg header pages (not raw chunks) for decoder initialization — see [c3-104 Ogg Header Replay](../../c3-1-server/c3-104-audio-pipeline/README.md#ogg-header-page-replay-late-joiners).

## NowPlayingBar Component

Fixed bottom bar with:

| Section | Content |
|---------|---------|
| Left | Song title, thumbnail, submitter |
| Center | Play/pause, seek progress bar |
| Right | Vote count, status badge, volume slider |

### Status Badges

| Badge | Condition |
|-------|-----------|
| LIVE | Audio playing |
| PREPARING | Audio processing/buffering |
| STANDBY | No song playing |
| LOADING | Fetching stream |

### Volume Persistence

Volume level persisted to `localStorage` and restored on page load.

### Cross-Component Signal

`AUTO_START_AUDIO_EVENT` custom event coordinates auto-start between PlaylistQueueSection clicks and NowPlayingBar.

## Dependencies

| Depends On | Purpose |
|------------|---------|
| c3-203 Real-Time State | Socket.IO audio events |
| C3-1 API Server | HTTP audio stream ([c3-104](../../c3-1-server/c3-104-audio-pipeline/README.md)) |

| Depended By | Purpose |
|-------------|---------|
| c3-204 Pages | Dashboard and app shell |
