# c3-104: Audio Pipeline

> Part of [C3-1: API Server](../README.md)

## Overview

| Aspect | Value |
|--------|-------|
| **Code Location** | `packages/server/src/lib/stream-session.ts`, `ffmpeg-pipeline.ts`, `yt-dlp.ts`, `audio-clients.ts`, `routes/audio.ts` |
| **Audio Format** | Ogg Opus, 48kHz stereo, 160kbps |
| **Delivery** | HTTP chunked transfer encoding |
| **Page Duration** | 200ms Ogg pages (~3600 bytes, ~5 chunks/sec) |

Server-side audio streaming pipeline: extract YouTube audio URL (yt-dlp) → transcode to Ogg Opus (FFmpeg) → dispatch to connected HTTP clients with prebuffering and coalesced flushing.

## Component Diagram

```mermaid
flowchart LR
    YOUTUBE["YouTube CDN"]

    subgraph c3_104["c3-104: Audio Pipeline"]
        YT_DLP["yt-dlp\n(URL extraction)"]
        FFMPEG["FFmpeg\n(Ogg Opus encoding)"]
        SESSION["Stream Session\n(lifecycle + prefetch)"]
        CLIENTS["Audio Clients\n(HTTP registry)"]
        ROUTE["GET /audio/stream"]
    end

    BROWSER["Browser"]

    SESSION -->|"extractAudioUrl()"| YT_DLP
    YT_DLP -->|"CDN URL"| YOUTUBE
    SESSION -->|"createFfmpegPipeline()"| FFMPEG
    FFMPEG -->|"Ogg chunks"| CLIENTS
    CLIENTS -->|"HTTP chunked"| ROUTE
    ROUTE -->|"Ogg Opus stream"| BROWSER
```

## Audio Flow

```mermaid
sequenceDiagram
    participant Admin
    participant Session as Stream Session
    participant YtDlp as yt-dlp
    participant FFmpeg
    participant Clients as Audio Clients
    participant Browser

    Admin->>Session: playAudio(youtubeId)
    Session->>Session: Kill previous session + await pendingCleanup
    Session->>Session: consumePrefetchedSource() or extract fresh
    Session->>YtDlp: extractAudioUrl(youtubeId)
    YtDlp-->>Session: { url, format }
    Session->>FFmpeg: createFfmpegPipeline(url, seekSeconds)
    FFmpeg->>Clients: pushAudioChunk(chunk)
    Note over Clients: Extract Ogg headers (granule=0)
    Note over Clients: Prebuffer for 500ms
    Clients->>Browser: Flush coalesced chunks
    Note over Clients: Then flush every 500ms
    Session->>Session: broadcastAudioReady()
    Browser->>Clients: GET /audio/stream?clientId=uuid
    Clients->>Browser: Replay Ogg header pages + live chunks
```

## Stream Session Lifecycle

### States

| State | Description |
|-------|-------------|
| **Playing** | Active FFmpeg process, streaming chunks |
| **Paused** | FFmpeg killed, position saved for resume |
| **Stopped** | No active session |
| **Processing** | Extracting URL or spawning FFmpeg |

### Operations

| Operation | Behavior |
|-----------|----------|
| `playAudio()` | Kill previous session, extract URL (or use prefetched), spawn FFmpeg |
| `stopAudio()` | Graceful kill with cleanup |
| `pauseAudio()` | Kill FFmpeg, save elapsed position |
| `resumeAudio()` | Re-extract URL, seek to saved position |
| `seekAudio()` | Kill + restart FFmpeg with `-ss` flag |

### Stale Request Prevention

`latestPlayRequestId` incremented on each play/seek/resume. Checked at 3 points (after extraction, after pipeline creation, during streaming) to abort if a newer request superseded it.

### Retry Logic

- **yt-dlp extraction:** Up to 2 retries with 1.5s delay between attempts
- **FFmpeg failures:** Up to 3 retries, resume from elapsed position. Closes all HTTP clients so they reconnect fresh (avoids mixed headers).
- **PID reuse safety:** `await pendingCleanup` before spawning new process
- **Grace period:** If song duration known, kill FFmpeg at `duration + 30s`

## yt-dlp Format Fallback

```
bestaudio[acodec=opus]      → Preferred: native Opus
bestaudio[acodec^=mp4a]     → Fallback: MP4 audio
bestaudio                   → Last resort: any codec
```

Timeout: 60 seconds per extraction attempt. Stderr drained in background to prevent pipe blocking.

## FFmpeg Configuration

```
Input:  YouTube CDN URL (with reconnect flags + user-agent)
Seek:   -ss {seconds} (when seeking)
Audio:  libopus @ 48kHz stereo @ 160kbps, 60ms frames, compression_level 5
Output: Ogg container, 200ms pages (-page_duration 200000), -flush_packets 1, stdout pipe
```

No `-af volume` filter — avoids per-sample multiply overhead. CDN reconnection enabled (`-reconnect 1`, `-reconnect_streamed 1`, `-reconnect_delay_max 5`).

## Client Registry & Buffering

### Closed-Loop Buffer Transfer

```mermaid
flowchart TB
    FFMPEG["FFmpeg stdout\n(~200ms Ogg pages)"]
    HEADERS["Ogg Header Extraction\n(RFC 3533 parsing)"]
    PREBUF["Prebuffer Queue\n(accumulate for 500ms)"]
    FLUSH["Coalesced Flush Timer\n(every 500ms)"]
    SINK["Bun.ArrayBufferSink\n(efficient reallocation)"]
    CLIENT["HTTP Clients"]

    FFMPEG --> HEADERS
    FFMPEG --> PREBUF
    HEADERS -->|"OpusHead + OpusTags\n(granule_position = 0)"| CLIENT
    PREBUF -->|"After 500ms threshold"| FLUSH
    FLUSH --> SINK
    SINK -->|"Single coalesced write"| CLIENT
```

### Ogg Header Page Replay (Late Joiners)

Instead of replaying raw startup chunks, the system parses Ogg page boundaries per RFC 3533 and extracts only header pages where `granule_position = 0` (OpusHead + OpusTags). This lets late-joining decoders initialize without hearing stale audio from timestamp 0:00.

```
Ogg page layout:
  [OggS 4B] [version 1B] [flags 1B] [granule 8B] [serial 4B] [seq 4B] [CRC 4B] [segments 1B] [table...] [data...]

granule_position = 0  → Header page → captured for replay
granule_position > 0  → Audio page  → stop capturing
```

### Prebuffer & Coalescing

| Phase | Behavior |
|-------|----------|
| **Prebuffer** (T=0 → T+500ms) | Chunks accumulate in queue. No client receives data yet. |
| **Prebuffer flush** (T=500ms) | Coalesce entire queue → single write to all clients → start flush timer |
| **Steady state** (T>500ms) | Chunks accumulate in `flushPool` → coalesced via `ArrayBufferSink` every 500ms |

- All clients start playback simultaneously (no per-client jitter)
- `AUDIO_FLUSH_INTERVAL_MS = 500` reduces TCP writes ~2.5x vs per-chunk delivery
- Client dedup: same `clientId` reconnection closes old stream

## Prefetch & Auto-Advance

```mermaid
sequenceDiagram
    participant Session as Stream Session
    participant DB as Database
    participant YtDlp as yt-dlp

    Note over Session: Song A playing + prebuffer done
    Session->>DB: Query ranked songs
    DB-->>Session: Next candidate (by votes, played, created_at)
    Session->>YtDlp: Background prefetch extraction
    YtDlp-->>Session: Cache { youtubeId, sourceUrl, fetchedAtMs }
    Note over Session: Song A finishes
    Session->>Session: consumePrefetchedAutoAdvanceSource()
    alt Prefetch fresh (< 6 hours)
        Session->>Session: Use cached URL (skip yt-dlp)
    else Stale or missing
        Session->>YtDlp: Extract fresh URL
    end
    Session->>Session: playAudio(nextSong)
```

- **Trigger:** After prebuffer completes, or when queue reorders (`handleQueueOrderChanged`)
- **Generation tracking:** `prefetchGeneration` incremented when next candidate changes; stale fetches abort
- **Cache TTL:** 6 hours — after that, re-extract
- **Non-blocking:** Prefetch runs in background, never delays song transitions

## Dependencies

| Depends On | Purpose |
|------------|---------|
| c3-103 Real-Time | Broadcast audio events |

| Depended By | Purpose |
|-------------|---------|
| c3-101 HTTP API | Admin audio controls |
| c3-107 Queue Engine | Auto-advance triggers playback |
