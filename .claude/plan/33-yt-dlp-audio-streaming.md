# yt-dlp Audio Streaming Player — Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** Replace the react-youtube iframe player with a custom audio streaming system that uses yt-dlp + FFmpeg on the server to extract and transcode YouTube audio, streams Ogg Opus chunks via Socket.IO binary events, and plays them in the browser via Web Audio API — bypassing YouTube's embedding restrictions entirely.

**Architecture:** Server spawns yt-dlp as a subprocess to extract direct CDN audio URLs, then spawns FFmpeg to transcode from CDN → Ogg Opus 48kHz stereo at 128kbps piped to stdout. Stdout chunks are broadcast to all connected Socket.IO clients as binary `audio:chunk` events. The browser decodes chunks with `ogg-opus-decoder` and schedules playback via Web Audio API's `AudioBufferSourceNode`. Auto-advance triggers when FFmpeg exits (song finished) or on error. The server acts as a full audio proxy — the browser never contacts YouTube directly.

**Tech Stack:** Bun runtime (Bun.spawn for subprocesses), Hono, Socket.IO v4 (binary events), ogg-opus-decoder (npm), Web Audio API, React 19, TanStack Query

---

## Prerequisites

Before starting implementation, ensure these system binaries are installed:

```bash
# Install yt-dlp
brew install yt-dlp    # macOS
# or: pip install yt-dlp[default]

# Install FFmpeg (with libopus support)
brew install ffmpeg     # macOS

# Verify installations
yt-dlp --version        # Should print 2025.11.12 or later
ffmpeg -version         # Should print 5.0+
```

yt-dlp requires a JavaScript runtime (Deno/Node/Bun) for YouTube signature resolution. Since our server runs on Bun, this is already available.

---

### Task 1: Add shared types and constants for audio streaming

**Files:**
- Modify: `packages/shared/src/types.ts`
- Modify: `packages/shared/src/constants.ts`

**Step 1: Add audio Socket.IO events and types to `packages/shared/src/types.ts`**

Add to the `SocketEvent` object (after `QUEUE_RESET`):

```typescript
  AUDIO_CHUNK: "audio:chunk",
  AUDIO_READY: "audio:ready",
  AUDIO_FINISHED: "audio:finished",
  AUDIO_ERROR: "audio:error",
```

Add a new interface after `NowPlaying`:

```typescript
export interface AudioStreamInfo {
  youtubeId: string;
  title: string;
  thumbnailUrl: string | null;
  durationSeconds: number | null;
}
```

Update the `SocketEventMap` type to include the new events:

```typescript
  [SocketEvent.AUDIO_CHUNK]: (chunk: ArrayBuffer) => void;
  [SocketEvent.AUDIO_READY]: (info: AudioStreamInfo) => void;
  [SocketEvent.AUDIO_FINISHED]: () => void;
  [SocketEvent.AUDIO_ERROR]: (payload: { message: string }) => void;
```

**Step 2: Add audio streaming constants to `packages/shared/src/constants.ts`**

```typescript
/** Audio stream sample rate in Hz */
export const AUDIO_STREAM_SAMPLE_RATE = 48_000;

/** Audio stream channel count (stereo) */
export const AUDIO_STREAM_CHANNELS = 2;

/** Default Opus encoding bitrate in bps */
export const AUDIO_STREAM_BITRATE = 128_000;

/** Milliseconds of audio to prebuffer before playback starts */
export const AUDIO_PREBUFFER_MS = 500;

/** Maximum audio buffer in milliseconds (drop oldest on overflow) */
export const AUDIO_MAX_BUFFER_MS = 2_000;

/** Target milliseconds of audio scheduled ahead of current time */
export const AUDIO_SCHEDULED_AHEAD_MS = 500;

/** yt-dlp extraction timeout in milliseconds */
export const YT_DLP_TIMEOUT_MS = 15_000;

/** Maximum FFmpeg auto-retry count on premature ending */
export const FFMPEG_MAX_RETRIES = 3;

/** Grace period after expected song duration before force-killing FFmpeg (ms) */
export const FFMPEG_GRACE_PERIOD_MS = 30_000;
```

**Step 3: Type-check**

Run: `pnpm -r typecheck`
Expected: No errors

**Step 4: Lint**

Run: `pnpm lint`
Expected: No errors (run `pnpm lint:fix` if auto-fixable issues)

**Step 5: Commit**

```bash
git add packages/shared/src/types.ts packages/shared/src/constants.ts
git commit -m "feat(shared): add audio streaming types, events, and constants"
```

---

### Task 2: Create yt-dlp extraction module

**Files:**
- Create: `packages/server/src/lib/yt-dlp.ts`

**Step 1: Create the yt-dlp extraction module**

Create `packages/server/src/lib/yt-dlp.ts`:

```typescript
import { YT_DLP_TIMEOUT_MS } from "@music-player/shared";

const YT_DLP_BIN = process.env.YT_DLP_PATH ?? "yt-dlp";

/** Result from yt-dlp audio URL extraction */
export interface YtDlpExtractResult {
  url: string;
  format: string;
}

/**
 * Extract a direct audio stream URL from YouTube using yt-dlp.
 * Tries multiple format selectors with fallback chain.
 */
export async function extractAudioUrl(youtubeId: string): Promise<YtDlpExtractResult> {
  const videoUrl = `https://www.youtube.com/watch?v=${youtubeId}`;
  const formatChain = ["bestaudio/best", "bestaudio", "best"];

  for (const format of formatChain) {
    try {
      const url = await runYtDlp(videoUrl, format);
      return { url, format };
    } catch {
      // Try next format in chain
    }
  }

  // Final fallback: no format selector
  const url = await runYtDlp(videoUrl, null);
  return { url, format: "default" };
}

async function runYtDlp(videoUrl: string, format: string | null): Promise<string> {
  const args = [
    "--get-url",
    "--no-playlist",
    "--no-warnings",
    "--no-check-certificate",
    "--socket-timeout",
    "10",
  ];

  if (format) {
    args.push("-f", format);
  }

  args.push(videoUrl);

  const proc = Bun.spawn([YT_DLP_BIN, ...args], {
    stdout: "pipe",
    stderr: "pipe",
  });

  const timeoutId = setTimeout(() => {
    proc.kill();
  }, YT_DLP_TIMEOUT_MS);

  try {
    const [stdout, stderr] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
    ]);

    const exitCode = await proc.exited;
    clearTimeout(timeoutId);

    if (exitCode !== 0) {
      throw new Error(`yt-dlp failed (exit ${exitCode}): ${stderr.trim()}`);
    }

    const url = stdout.trim().split("\n")[0];
    if (!url) {
      throw new Error("yt-dlp returned empty URL");
    }

    return url;
  } catch (error) {
    clearTimeout(timeoutId);
    throw error;
  }
}
```

**Step 2: Type-check**

Run: `pnpm -r typecheck`
Expected: No errors

**Step 3: Lint**

Run: `pnpm lint`
Expected: No errors

**Step 4: Commit**

```bash
git add packages/server/src/lib/yt-dlp.ts
git commit -m "feat(server): add yt-dlp audio URL extraction module"
```

---

### Task 3: Create FFmpeg pipeline module

**Files:**
- Create: `packages/server/src/lib/ffmpeg-pipeline.ts`

**Step 1: Create the FFmpeg pipeline module**

Create `packages/server/src/lib/ffmpeg-pipeline.ts`:

```typescript
import { AUDIO_STREAM_BITRATE } from "@music-player/shared";
import type { Subprocess } from "bun";

const FFMPEG_BIN = process.env.FFMPEG_PATH ?? "ffmpeg";

export interface FfmpegPipeline {
  /** The FFmpeg subprocess */
  process: Subprocess;
  /** Readable stream of stdout (Ogg Opus chunks) */
  stdout: ReadableStream<Uint8Array>;
  /** Kill the FFmpeg process */
  kill: () => void;
  /** Whether the process has exited */
  exited: Promise<number>;
}

/**
 * Spawn an FFmpeg process that reads from a YouTube CDN stream URL
 * and outputs Ogg Opus audio to stdout in real-time.
 *
 * Based on Natashi's proven FFmpeg configuration for web playback.
 */
export function createFfmpegPipeline(streamUrl: string): FfmpegPipeline {
  const bitrate = process.env.AUDIO_STREAM_BITRATE
    ? parseInt(process.env.AUDIO_STREAM_BITRATE, 10)
    : AUDIO_STREAM_BITRATE;

  const args = [
    // Real-time output (prevents buffer overflow on long songs)
    "-re",
    // Reconnect on network issues (YouTube CDN can be flaky)
    "-reconnect", "1",
    "-reconnect_streamed", "1",
    "-reconnect_on_network_error", "1",
    "-reconnect_on_http_error", "4xx,5xx",
    "-reconnect_delay_max", "5",
    // HTTP headers to reduce CDN issues
    "-user_agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    "-referer", "https://www.youtube.com/",
    // Input
    "-i", streamUrl,
    // Audio processing
    "-af", "volume=1.00",
    "-ar", "48000",
    "-ac", "2",
    // Opus encoding
    "-c:a", "libopus",
    "-b:a", String(bitrate),
    "-vbr", "on",
    "-compression_level", "10",
    "-frame_duration", "20",
    "-application", "audio",
    // Output format: Ogg container with 20ms pages for low-latency
    "-f", "ogg",
    "-page_duration", "20000",
    "-flush_packets", "1",
    // No video
    "-vn",
    // Output to stdout
    "pipe:1",
  ];

  const proc = Bun.spawn([FFMPEG_BIN, ...args], {
    stdout: "pipe",
    stderr: "pipe",
  });

  // Log stderr asynchronously (for debugging, don't block)
  void drainStderr(proc);

  return {
    process: proc,
    stdout: proc.stdout as ReadableStream<Uint8Array>,
    kill: () => {
      try {
        proc.kill();
      } catch {
        // Process may already be dead
      }
    },
    exited: proc.exited,
  };
}

async function drainStderr(proc: Subprocess): Promise<void> {
  try {
    const stderr = await new Response(proc.stderr).text();
    if (stderr.includes("403") || stderr.includes("Server returned 4")) {
      console.error("[ffmpeg] HTTP error detected in stderr:", stderr.slice(0, 500));
    }
  } catch {
    // Ignore stderr read errors
  }
}
```

**Step 2: Type-check**

Run: `pnpm -r typecheck`
Expected: No errors

**Step 3: Lint**

Run: `pnpm lint`
Expected: No errors

**Step 4: Commit**

```bash
git add packages/server/src/lib/ffmpeg-pipeline.ts
git commit -m "feat(server): add FFmpeg pipeline module for Ogg Opus transcoding"
```

---

### Task 4: Create stream session manager

**Files:**
- Create: `packages/server/src/lib/stream-session.ts`
- Modify: `packages/server/src/lib/broadcast.ts` (add audio broadcast functions)

**Step 1: Add audio broadcast functions to `packages/server/src/lib/broadcast.ts`**

Add these imports at the top:

```typescript
import type { AudioStreamInfo } from "@music-player/shared";
```

Add `AudioStreamInfo` to the existing import from `@music-player/shared` if types are already imported from there, otherwise add a new import line.

Add these functions at the bottom of the file:

```typescript
export function broadcastAudioChunk(chunk: Buffer): void {
  io.emit(SocketEvent.AUDIO_CHUNK, chunk);
}

export function broadcastAudioReady(info: AudioStreamInfo): void {
  io.emit(SocketEvent.AUDIO_READY, info);
}

export function broadcastAudioFinished(): void {
  io.emit(SocketEvent.AUDIO_FINISHED);
}

export function broadcastAudioError(message: string): void {
  io.emit(SocketEvent.AUDIO_ERROR, { message });
}
```

Also add `SocketEvent` to the existing import from `@music-player/shared` if not already imported (it should be — check the existing imports).

**Step 2: Create the stream session manager**

Create `packages/server/src/lib/stream-session.ts`:

```typescript
import { FFMPEG_GRACE_PERIOD_MS, FFMPEG_MAX_RETRIES } from "@music-player/shared";
import type { AudioStreamInfo } from "@music-player/shared";
import {
  broadcastAudioChunk,
  broadcastAudioError,
  broadcastAudioFinished,
  broadcastAudioReady,
} from "./broadcast.js";
import { createFfmpegPipeline } from "./ffmpeg-pipeline.js";
import type { FfmpegPipeline } from "./ffmpeg-pipeline.js";
import { extractAudioUrl } from "./yt-dlp.js";

interface ActiveSession {
  youtubeId: string;
  title: string;
  thumbnailUrl: string | null;
  durationSeconds: number | null;
  pipeline: FfmpegPipeline;
  startedAt: number;
  retryCount: number;
}

let activeSession: ActiveSession | null = null;
let gracePeriodTimer: ReturnType<typeof setTimeout> | null = null;

/**
 * Start streaming audio for a YouTube video.
 * Kills any existing session first.
 */
export async function playAudio(
  youtubeId: string,
  title: string,
  thumbnailUrl: string | null,
  durationSeconds: number | null,
): Promise<void> {
  // Stop existing session
  stopAudio();

  console.log(`[stream] Starting audio for ${youtubeId}: ${title}`);

  try {
    const { url } = await extractAudioUrl(youtubeId);
    const pipeline = createFfmpegPipeline(url);

    activeSession = {
      youtubeId,
      title,
      thumbnailUrl,
      durationSeconds,
      pipeline,
      startedAt: Date.now(),
      retryCount: 0,
    };

    const info: AudioStreamInfo = {
      youtubeId,
      title,
      thumbnailUrl,
      durationSeconds,
    };
    broadcastAudioReady(info);

    // Start reading and broadcasting audio chunks
    void streamAudioChunks(pipeline, youtubeId);

    // Set up grace period timer to force-kill if song runs too long
    if (durationSeconds) {
      const timeout = durationSeconds * 1000 + FFMPEG_GRACE_PERIOD_MS;
      gracePeriodTimer = setTimeout(() => {
        if (activeSession?.youtubeId === youtubeId) {
          console.log(`[stream] Grace period expired for ${youtubeId}, stopping`);
          stopAudio();
          broadcastAudioFinished();
        }
      }, timeout);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown extraction error";
    console.error(`[stream] Failed to start audio for ${youtubeId}:`, message);
    broadcastAudioError(message);
  }
}

/**
 * Stop the current audio session and clean up.
 */
export function stopAudio(): void {
  if (gracePeriodTimer) {
    clearTimeout(gracePeriodTimer);
    gracePeriodTimer = null;
  }

  if (activeSession) {
    console.log(`[stream] Stopping audio for ${activeSession.youtubeId}`);
    activeSession.pipeline.kill();
    activeSession = null;
  }
}

/**
 * Check if audio is currently streaming.
 */
export function isAudioPlaying(): boolean {
  return activeSession !== null;
}

/**
 * Get info about the current streaming session.
 */
export function getCurrentStreamInfo(): AudioStreamInfo | null {
  if (!activeSession) return null;
  return {
    youtubeId: activeSession.youtubeId,
    title: activeSession.title,
    thumbnailUrl: activeSession.thumbnailUrl,
    durationSeconds: activeSession.durationSeconds,
  };
}

async function streamAudioChunks(pipeline: FfmpegPipeline, youtubeId: string): Promise<void> {
  const reader = pipeline.stdout.getReader();

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      // Only broadcast if this is still the active session
      if (activeSession?.youtubeId !== youtubeId) break;

      broadcastAudioChunk(Buffer.from(value));
    }
  } catch (error) {
    console.error(`[stream] Error reading FFmpeg stdout for ${youtubeId}:`, error);
  } finally {
    reader.releaseLock();
  }

  // FFmpeg exited — check if it was premature
  const exitCode = await pipeline.exited;

  // Only handle if this is still the active session
  if (activeSession?.youtubeId !== youtubeId) return;

  if (exitCode !== 0 && activeSession.retryCount < FFMPEG_MAX_RETRIES) {
    // Premature ending — retry with fresh URL
    console.log(
      `[stream] FFmpeg exited with code ${exitCode} for ${youtubeId}, retrying (${activeSession.retryCount + 1}/${FFMPEG_MAX_RETRIES})`,
    );
    activeSession.retryCount++;

    try {
      const { url } = await extractAudioUrl(youtubeId);
      const newPipeline = createFfmpegPipeline(url);
      activeSession.pipeline = newPipeline;
      void streamAudioChunks(newPipeline, youtubeId);
      return;
    } catch (retryError) {
      console.error(`[stream] Retry extraction failed for ${youtubeId}:`, retryError);
    }
  }

  // Stream finished (either normally or after retries exhausted)
  if (activeSession?.youtubeId === youtubeId) {
    stopAudio();
    broadcastAudioFinished();
  }
}
```

**Step 3: Type-check**

Run: `pnpm -r typecheck`
Expected: No errors

**Step 4: Lint**

Run: `pnpm lint`
Expected: No errors (run `pnpm lint:fix` if auto-fixable issues)

**Step 5: Commit**

```bash
git add packages/server/src/lib/stream-session.ts packages/server/src/lib/broadcast.ts
git commit -m "feat(server): add stream session manager with yt-dlp + FFmpeg pipeline"
```

---

### Task 5: Integrate stream session with now-playing flow

**Files:**
- Modify: `packages/server/src/lib/now-playing.ts`
- Modify: `packages/server/src/routes/internal.ts` (mark-played, skip-replay, report-unplayable)

**Step 1: Modify `now-playing.ts` to trigger audio streaming**

In `packages/server/src/lib/now-playing.ts`, add import at the top:

```typescript
import { playAudio } from "./stream-session.js";
```

Modify the `checkNowPlaying` function — after the `broadcastNowPlayingChanged(top)` call, add audio streaming trigger:

```typescript
  // Start streaming audio for the new now-playing song
  void playAudio(
    top.youtube_id,
    top.title,
    top.thumbnail_url,
    null, // duration not available from RankedSong
  );
```

The full function should look like:

```typescript
export async function checkNowPlaying(
  poster: (text: string) => Promise<void> = postToMusic,
): Promise<void> {
  const ranked = getRankedSongs();
  if (ranked.length === 0) return;

  const top = ranked[0];
  const previousId = getAppState("now_playing_id");

  if (String(top.id) === previousId) return;

  setAppState("now_playing_id", String(top.id));

  const nameRow = stmtDisplayName.get(top.added_by) as { display_name: string } | null;
  const displayName = nameRow?.display_name ?? top.added_by;
  const text = `🎵 Now Playing: *${top.title}* — added by @${displayName}`;
  await poster(text);
  broadcastNowPlayingChanged(top);

  // Start streaming audio for the new now-playing song
  void playAudio(
    top.youtube_id,
    top.title,
    top.thumbnail_url,
    null,
  );
}
```

**Step 2: Modify `skip-replay` route to trigger audio streaming**

In `packages/server/src/routes/internal.ts`, find the `/playlist/skip-replay` route. It already broadcasts `broadcastNowPlayingChanged(nowPlaying)`. After that line, add:

```typescript
  // Start streaming the next replay song
  void playAudio(
    nowPlaying.youtube_id,
    nowPlaying.title,
    nowPlaying.thumbnail_url,
    nowPlaying.duration_seconds,
  );
```

Add the import at the top of the file:

```typescript
import { playAudio, stopAudio } from "../lib/stream-session.js";
```

**Step 3: Modify `mark-played` route**

In the `/playlist/mark-played` route, before calling `await checkNowPlaying()`, add:

```typescript
  // Stop current audio stream before advancing
  stopAudio();
```

This ensures the old stream is killed before the next song starts.

**Step 4: Modify `report-unplayable` route**

In the `/playlist/report-unplayable` route, after the blacklisting logic and before `await checkNowPlaying()`, add:

```typescript
  stopAudio();
```

**Step 5: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 6: Commit**

```bash
git add packages/server/src/lib/now-playing.ts packages/server/src/routes/internal.ts
git commit -m "feat(server): integrate audio streaming with now-playing and auto-advance flow"
```

---

### Task 6: Add `audio:finished` handler for server-side auto-advance

**Files:**
- Create: `packages/server/src/lib/audio-advance.ts`
- Modify: `packages/server/src/index.ts`

**Step 1: Create the audio advance handler**

The current auto-advance relies on the browser's `onEnded` callback to call `markSongPlayed`. With server-side streaming, the server knows when a song finishes (FFmpeg exits). We need a server-side listener that triggers mark-played when `audio:finished` is broadcast.

Create `packages/server/src/lib/audio-advance.ts`:

```typescript
import { SocketEvent } from "@music-player/shared";
import { getRankedSongs } from "./broadcast.js";
import db from "./db.js";
import { io } from "./io.js";
import { checkNowPlaying } from "./now-playing.js";
import { awardPoints } from "./points.js";
import { todayHCM } from "./time.js";

const POINTS_SONG_PLAYED = 3;

/**
 * Initialize the audio auto-advance listener.
 * When the stream session broadcasts audio:finished, this handler
 * marks the current song as played and triggers the next song.
 */
export function initAudioAutoAdvance(): void {
  // Listen on the server-side Socket.IO for our own audio:finished broadcast.
  // We use a simple event-driven approach instead of importing stream-session
  // to avoid circular dependencies.
  io.on("connection", (socket) => {
    // Nothing per-client needed — auto-advance is server-triggered
  });
}

/**
 * Called by stream-session when audio finishes playing.
 * Marks the current now-playing song as played and triggers auto-advance.
 */
export async function handleAudioFinished(): Promise<void> {
  const today = todayHCM();

  // Find current now-playing song (top active)
  type SongRow = { id: number; added_by: string; status: string };
  const song = db
    .prepare(
      `SELECT s.id, s.added_by, s.status
       FROM songs s
       LEFT JOIN votes v ON v.song_id = s.id
       WHERE s.date = ?1 AND s.status = 'active'
       GROUP BY s.id
       ORDER BY COUNT(DISTINCT v.user_id) DESC, s.created_at ASC
       LIMIT 1`,
    )
    .get(today) as SongRow | null;

  if (!song) {
    // No active songs — likely in replay mode, skip-replay handles this
    return;
  }

  // Mark as played
  db.prepare("UPDATE songs SET status = 'played' WHERE id = ?1").run(song.id);

  // Award points
  awardPoints(song.added_by, POINTS_SONG_PLAYED, "song_played", String(song.id));

  // Broadcast queue update and trigger next song
  const ranked = getRankedSongs();
  const { broadcastQueueUpdated } = await import("./broadcast.js");
  broadcastQueueUpdated(ranked);
  await checkNowPlaying();
}
```

**Step 2: Wire up audio-finished callback in stream-session.ts**

Modify `packages/server/src/lib/stream-session.ts` — import and call `handleAudioFinished`:

Add import at the top:

```typescript
import { handleAudioFinished } from "./audio-advance.js";
```

In the `streamAudioChunks` function, at the bottom where `broadcastAudioFinished()` is called, change:

```typescript
  // Stream finished (either normally or after retries exhausted)
  if (activeSession?.youtubeId === youtubeId) {
    stopAudio();
    broadcastAudioFinished();
  }
```

To:

```typescript
  // Stream finished (either normally or after retries exhausted)
  if (activeSession?.youtubeId === youtubeId) {
    const wasNormalExit = exitCode === 0;
    stopAudio();
    broadcastAudioFinished();

    // Trigger server-side auto-advance for normal completion
    if (wasNormalExit) {
      void handleAudioFinished();
    }
  }
```

**Step 3: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 4: Commit**

```bash
git add packages/server/src/lib/audio-advance.ts packages/server/src/lib/stream-session.ts
git commit -m "feat(server): add server-side auto-advance on audio stream completion"
```

---

### Task 7: Add graceful shutdown for audio streaming

**Files:**
- Modify: `packages/server/src/index.ts`

**Step 1: Add shutdown handler**

In `packages/server/src/index.ts`, add import:

```typescript
import { stopAudio } from "./lib/stream-session.js";
```

Add process signal handlers before the `export default`:

```typescript
// Graceful shutdown: kill FFmpeg process on server exit
function handleShutdown(): void {
  console.log("[server] Shutting down, stopping audio stream...");
  stopAudio();
  process.exit(0);
}

process.on("SIGINT", handleShutdown);
process.on("SIGTERM", handleShutdown);
```

**Step 2: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 3: Commit**

```bash
git add packages/server/src/index.ts
git commit -m "feat(server): add graceful shutdown for audio streaming"
```

---

### Task 8: Install ogg-opus-decoder in web package

**Files:**
- Modify: `packages/web/package.json`

**Step 1: Install the dependency**

Run:

```bash
pnpm --filter @music-player/web add ogg-opus-decoder
```

Expected: Package added to `packages/web/package.json` dependencies.

**Step 2: Verify installation**

Run: `pnpm install`
Expected: No errors

**Step 3: Commit**

```bash
git add packages/web/package.json pnpm-lock.yaml
git commit -m "chore(web): add ogg-opus-decoder dependency for audio streaming"
```

---

### Task 9: Create browser audio player hook

**Files:**
- Create: `packages/web/src/hooks/useAudioPlayer.ts`

**Step 1: Create the Web Audio API player hook**

Create `packages/web/src/hooks/useAudioPlayer.ts`:

```typescript
import {
  AUDIO_MAX_BUFFER_MS,
  AUDIO_PREBUFFER_MS,
  AUDIO_SCHEDULED_AHEAD_MS,
  AUDIO_STREAM_CHANNELS,
  AUDIO_STREAM_SAMPLE_RATE,
} from "@music-player/shared";
import { useCallback, useEffect, useRef, useState } from "react";

interface AudioPlayerState {
  isPlaying: boolean;
  currentTime: number;
  isBuffering: boolean;
}

interface UseAudioPlayerReturn {
  /** Feed an Ogg Opus chunk to the decoder and scheduler */
  playChunk: (data: ArrayBuffer) => void;
  /** Stop playback and clear all buffers */
  stop: () => void;
  /** Set volume (0.0 - 1.0) */
  setVolume: (volume: number) => void;
  /** Current player state */
  state: AudioPlayerState;
}

interface DecodedBuffer {
  audioBuffer: AudioBuffer;
  duration: number;
}

export function useAudioPlayer(): UseAudioPlayerReturn {
  const [state, setState] = useState<AudioPlayerState>({
    isPlaying: false,
    currentTime: 0,
    isBuffering: true,
  });

  const audioContextRef = useRef<AudioContext | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);
  const decoderRef = useRef<import("ogg-opus-decoder").OggOpusDecoder | null>(null);
  const bufferQueueRef = useRef<DecodedBuffer[]>([]);
  const nextPlayTimeRef = useRef(0);
  const totalBufferedMsRef = useRef(0);
  const playbackStartedRef = useRef(false);
  const progressIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const playbackStartTimeRef = useRef(0);
  const isStoppedRef = useRef(false);

  // Initialize AudioContext and decoder on mount
  useEffect(() => {
    let mounted = true;

    async function init(): Promise<void> {
      const { OggOpusDecoder } = await import("ogg-opus-decoder");
      const decoder = new OggOpusDecoder();
      await decoder.ready;

      if (!mounted) {
        decoder.free();
        return;
      }

      decoderRef.current = decoder;
    }

    void init();

    return () => {
      mounted = false;
      decoderRef.current?.free();
      decoderRef.current = null;
      audioContextRef.current?.close();
      audioContextRef.current = null;
      if (progressIntervalRef.current) {
        clearInterval(progressIntervalRef.current);
      }
    };
  }, []);

  const ensureAudioContext = useCallback((): {
    ctx: AudioContext;
    gain: GainNode;
  } | null => {
    if (audioContextRef.current && gainNodeRef.current) {
      return { ctx: audioContextRef.current, gain: gainNodeRef.current };
    }

    try {
      const ctx = new AudioContext({ sampleRate: AUDIO_STREAM_SAMPLE_RATE });
      const gain = ctx.createGain();
      gain.connect(ctx.destination);
      audioContextRef.current = ctx;
      gainNodeRef.current = gain;
      return { ctx, gain };
    } catch {
      return null;
    }
  }, []);

  const scheduleBuffers = useCallback(() => {
    const audio = ensureAudioContext();
    if (!audio) return;
    const { ctx, gain } = audio;

    const now = ctx.currentTime;
    if (nextPlayTimeRef.current < now) {
      nextPlayTimeRef.current = now + 0.05; // 50ms gap to avoid clicks
    }

    const targetAhead = AUDIO_SCHEDULED_AHEAD_MS / 1000;
    while (
      bufferQueueRef.current.length > 0 &&
      nextPlayTimeRef.current - now < targetAhead
    ) {
      const item = bufferQueueRef.current.shift();
      if (!item) break;

      const source = ctx.createBufferSource();
      source.buffer = item.audioBuffer;
      source.connect(gain);
      source.start(nextPlayTimeRef.current);
      nextPlayTimeRef.current += item.duration;
    }
  }, [ensureAudioContext]);

  const playChunk = useCallback(
    (data: ArrayBuffer) => {
      if (isStoppedRef.current) return;

      const decoder = decoderRef.current;
      if (!decoder) return;

      const audio = ensureAudioContext();
      if (!audio) return;
      const { ctx } = audio;

      try {
        const decoded = decoder.decodeFrame(new Uint8Array(data));
        if (!decoded || !decoded.channelData || decoded.channelData.length === 0) return;

        const numSamples = decoded.channelData[0].length;
        const duration = numSamples / decoded.sampleRate;

        const audioBuffer = ctx.createBuffer(
          AUDIO_STREAM_CHANNELS,
          numSamples,
          decoded.sampleRate,
        );

        for (let ch = 0; ch < Math.min(decoded.channelData.length, AUDIO_STREAM_CHANNELS); ch++) {
          audioBuffer.copyToChannel(decoded.channelData[ch], ch);
        }

        bufferQueueRef.current.push({ audioBuffer, duration });
        totalBufferedMsRef.current += duration * 1000;

        // Enforce max buffer
        while (totalBufferedMsRef.current > AUDIO_MAX_BUFFER_MS && bufferQueueRef.current.length > 1) {
          const dropped = bufferQueueRef.current.shift();
          if (dropped) {
            totalBufferedMsRef.current -= dropped.duration * 1000;
          }
        }

        // Start playback after prebuffer threshold
        if (!playbackStartedRef.current && totalBufferedMsRef.current >= AUDIO_PREBUFFER_MS) {
          playbackStartedRef.current = true;
          playbackStartTimeRef.current = Date.now();

          setState((prev) => ({ ...prev, isPlaying: true, isBuffering: false }));

          // Start progress tracking
          progressIntervalRef.current = setInterval(() => {
            const elapsed = (Date.now() - playbackStartTimeRef.current) / 1000;
            setState((prev) => ({ ...prev, currentTime: elapsed }));
          }, 250);
        }

        // Schedule buffered audio
        if (playbackStartedRef.current) {
          scheduleBuffers();
        }
      } catch (error) {
        console.error("[audio-player] Decode error:", error);
      }
    },
    [ensureAudioContext, scheduleBuffers],
  );

  const stop = useCallback(() => {
    isStoppedRef.current = true;

    if (progressIntervalRef.current) {
      clearInterval(progressIntervalRef.current);
      progressIntervalRef.current = null;
    }

    // Clear buffer queue
    bufferQueueRef.current = [];
    totalBufferedMsRef.current = 0;
    nextPlayTimeRef.current = 0;
    playbackStartedRef.current = false;

    // Close and recreate context to stop all scheduled sources
    audioContextRef.current?.close();
    audioContextRef.current = null;
    gainNodeRef.current = null;

    // Reset decoder for next song
    decoderRef.current?.reset();

    setState({ isPlaying: false, currentTime: 0, isBuffering: true });

    // Allow future playChunk calls
    isStoppedRef.current = false;
  }, []);

  const setVolume = useCallback((volume: number) => {
    const gain = gainNodeRef.current;
    if (gain) {
      gain.gain.setTargetAtTime(Math.max(0, Math.min(1, volume)), gain.context.currentTime, 0.01);
    }
  }, []);

  return { playChunk, stop, setVolume, state };
}
```

**Step 2: Type-check**

Run: `pnpm -r typecheck`
Expected: No errors (may need to verify ogg-opus-decoder types — if it doesn't ship types, add `// @ts-expect-error no types` or create a minimal declaration file)

**Step 3: Lint**

Run: `pnpm lint`
Expected: No errors

**Step 4: Commit**

```bash
git add packages/web/src/hooks/useAudioPlayer.ts
git commit -m "feat(web): add useAudioPlayer hook with Web Audio API and Ogg Opus decoding"
```

---

### Task 10: Create audio stream Socket.IO hook

**Files:**
- Create: `packages/web/src/hooks/useAudioStream.ts`

**Step 1: Create the Socket.IO audio stream listener hook**

Create `packages/web/src/hooks/useAudioStream.ts`:

```typescript
import type { AudioStreamInfo } from "@music-player/shared";
import { SocketEvent } from "@music-player/shared";
import { useEffect, useRef, useState } from "react";
import { socket } from "../lib/socket.js";
import { useAudioPlayer } from "./useAudioPlayer.js";

interface UseAudioStreamReturn {
  /** Whether audio is currently playing */
  isPlaying: boolean;
  /** Whether we're waiting for prebuffer to fill */
  isBuffering: boolean;
  /** Current playback time in seconds */
  currentTime: number;
  /** Info about the current stream (null if not streaming) */
  streamInfo: AudioStreamInfo | null;
  /** Last error message */
  error: string | null;
  /** Set volume (0.0 - 1.0) */
  setVolume: (volume: number) => void;
}

export function useAudioStream(): UseAudioStreamReturn {
  const { playChunk, stop, setVolume, state } = useAudioPlayer();
  const [streamInfo, setStreamInfo] = useState<AudioStreamInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const currentYoutubeIdRef = useRef<string | null>(null);

  useEffect(() => {
    function onAudioReady(info: AudioStreamInfo): void {
      // New song starting — reset player
      if (currentYoutubeIdRef.current !== info.youtubeId) {
        stop();
      }
      currentYoutubeIdRef.current = info.youtubeId;
      setStreamInfo(info);
      setError(null);
    }

    function onAudioChunk(chunk: ArrayBuffer): void {
      playChunk(chunk);
    }

    function onAudioFinished(): void {
      stop();
      currentYoutubeIdRef.current = null;
    }

    function onAudioError(payload: { message: string }): void {
      stop();
      setError(payload.message);
      currentYoutubeIdRef.current = null;
    }

    socket.on(SocketEvent.AUDIO_READY, onAudioReady);
    socket.on(SocketEvent.AUDIO_CHUNK, onAudioChunk);
    socket.on(SocketEvent.AUDIO_FINISHED, onAudioFinished);
    socket.on(SocketEvent.AUDIO_ERROR, onAudioError);

    return () => {
      socket.off(SocketEvent.AUDIO_READY, onAudioReady);
      socket.off(SocketEvent.AUDIO_CHUNK, onAudioChunk);
      socket.off(SocketEvent.AUDIO_FINISHED, onAudioFinished);
      socket.off(SocketEvent.AUDIO_ERROR, onAudioError);
    };
  }, [playChunk, stop]);

  return {
    isPlaying: state.isPlaying,
    isBuffering: state.isBuffering,
    currentTime: state.currentTime,
    streamInfo,
    error,
    setVolume,
  };
}
```

**Step 2: Type-check**

Run: `pnpm -r typecheck`
Expected: No errors

**Step 3: Lint**

Run: `pnpm lint`
Expected: No errors

**Step 4: Commit**

```bash
git add packages/web/src/hooks/useAudioStream.ts
git commit -m "feat(web): add useAudioStream hook for Socket.IO audio event handling"
```

---

### Task 11: Create AudioPlayer component

**Files:**
- Create: `packages/web/src/components/AudioPlayer.tsx`

**Step 1: Create the AudioPlayer component**

This replaces `YoutubePlayer.tsx`. It displays the thumbnail with an overlay showing playback progress, a volume control, and buffering state.

Create `packages/web/src/components/AudioPlayer.tsx`:

```typescript
import type { NowPlaying } from "@music-player/shared";
import { Loader2, Volume2, VolumeX } from "lucide-react";
import { type ReactNode, useCallback, useState } from "react";
import { youtubeThumbnail } from "../lib/youtube.js";
import { useAudioStream } from "../hooks/useAudioStream.js";

interface AudioPlayerProps {
  song: NowPlaying;
}

function formatTime(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export function AudioPlayer({ song }: AudioPlayerProps): ReactNode {
  const { isPlaying, isBuffering, currentTime, error, setVolume } = useAudioStream();
  const [volume, setVolumeState] = useState(0.8);
  const [isMuted, setIsMuted] = useState(false);

  const thumbnailUrl = song.thumbnail_url ?? youtubeThumbnail(song.youtube_id);

  const handleVolumeChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const newVolume = parseFloat(e.target.value);
      setVolumeState(newVolume);
      setVolume(newVolume);
      if (newVolume > 0) setIsMuted(false);
    },
    [setVolume],
  );

  const toggleMute = useCallback(() => {
    if (isMuted) {
      setVolume(volume);
      setIsMuted(false);
    } else {
      setVolume(0);
      setIsMuted(true);
    }
  }, [isMuted, volume, setVolume]);

  const progress =
    song.duration_seconds && song.duration_seconds > 0
      ? Math.min(currentTime / song.duration_seconds, 1)
      : 0;

  return (
    <div className="relative aspect-video w-full overflow-hidden rounded-xl bg-black">
      {/* Thumbnail */}
      <img
        src={thumbnailUrl}
        alt={song.title}
        className="h-full w-full object-cover"
      />

      {/* Buffering overlay */}
      {isBuffering && !error && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/50">
          <div className="flex flex-col items-center gap-2">
            <Loader2 className="h-8 w-8 animate-spin text-white" />
            <span className="text-xs text-white/80">Buffering...</span>
          </div>
        </div>
      )}

      {/* Error overlay */}
      {error && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/60">
          <div className="flex flex-col items-center gap-2 px-4 text-center">
            <span className="text-sm font-medium text-red-400">Playback Error</span>
            <span className="text-xs text-white/60">{error}</span>
          </div>
        </div>
      )}

      {/* Bottom controls bar */}
      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent px-3 pb-2 pt-8">
        {/* Progress bar */}
        <div className="mb-2 h-1 w-full overflow-hidden rounded-full bg-white/20">
          <div
            className="h-full rounded-full bg-green-accent transition-all duration-300"
            style={{ width: `${progress * 100}%` }}
          />
        </div>

        {/* Time and volume */}
        <div className="flex items-center justify-between">
          <span className="text-[11px] tabular-nums text-white/70">
            {isPlaying ? formatTime(currentTime) : "0:00"}
            {song.duration_seconds ? ` / ${formatTime(song.duration_seconds)}` : ""}
          </span>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleMute}
              className="text-white/70 transition-colors hover:text-white"
            >
              {isMuted || volume === 0 ? (
                <VolumeX className="h-4 w-4" />
              ) : (
                <Volume2 className="h-4 w-4" />
              )}
            </button>
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={isMuted ? 0 : volume}
              onChange={handleVolumeChange}
              className="h-1 w-16 cursor-pointer accent-green-accent"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
```

**Step 2: Type-check**

Run: `pnpm -r typecheck`
Expected: No errors

**Step 3: Lint**

Run: `pnpm lint`
Expected: No errors

**Step 4: Commit**

```bash
git add packages/web/src/components/AudioPlayer.tsx
git commit -m "feat(web): add AudioPlayer component with thumbnail, progress bar, and volume"
```

---

### Task 12: Replace YoutubePlayer with AudioPlayer in Dashboard

**Files:**
- Modify: `packages/web/src/routes/_app/index.tsx`

**Step 1: Update imports**

In `packages/web/src/routes/_app/index.tsx`:

Remove the import of `YoutubePlayer`:

```typescript
// REMOVE this line:
import { YoutubePlayer } from "../../components/YoutubePlayer.js";
```

Add the import of `AudioPlayer`:

```typescript
import { AudioPlayer } from "../../components/AudioPlayer.js";
```

**Step 2: Update NowPlayingPanel**

In the `NowPlayingPanel` component, replace the `<YoutubePlayer>` usage:

Change:

```typescript
      {/* Video player */}
      <YoutubePlayer
        videoId={song.youtube_id}
        fallbackThumbnail={song.thumbnail_url ?? youtubeThumbnail(song.youtube_id)}
        onEnded={() => onMarkPlayed(song.id)}
        onVideoError={() => onVideoError(song.id)}
      />
```

To:

```typescript
      {/* Audio player */}
      <AudioPlayer song={song} />
```

**Step 3: Clean up NowPlayingPanel props**

Since `AudioPlayer` handles its own events via Socket.IO (server-side auto-advance), the `onMarkPlayed` and `onVideoError` callbacks are no longer needed in `NowPlayingPanel`.

Remove `onMarkPlayed` and `onVideoError` from the `NowPlayingPanelProps` interface:

```typescript
interface NowPlayingPanelProps {
  song: NowPlaying | null;
  isReplay: boolean;
  onVote: (songId: number) => void;
  skipUsed: boolean;
  onSkip: (songId: number) => void;
  isSkipPending: boolean;
}
```

Remove them from the destructured parameters as well.

**Step 4: Clean up DashboardPage**

In the `DashboardPage` component, remove the props passed to `NowPlayingPanel` that are no longer needed:

Change:

```typescript
        <NowPlayingPanel
          song={nowPlaying}
          isReplay={isReplay}
          onVote={handleVote}
          skipUsed={skipUsed}
          onSkip={handleSkip}
          isSkipPending={skipMutation.isPending}
          onMarkPlayed={handleVideoEnded}
          onVideoError={handleVideoError}
        />
```

To:

```typescript
        <NowPlayingPanel
          song={nowPlaying}
          isReplay={isReplay}
          onVote={handleVote}
          skipUsed={skipUsed}
          onSkip={handleSkip}
          isSkipPending={skipMutation.isPending}
        />
```

Remove the `handleVideoEnded`, `handleVideoError`, `markPlayedMutation`, `skipReplayMutation`, and `reportUnplayableMutation` if they are no longer used anywhere else on the page. Check if `handleVideoEnded` is referenced elsewhere before removing.

**Note:** Keep `markPlayedMutation` and `skipReplayMutation` if they're used by the `LuckySkipButton` or other features. Only remove what's truly unused.

**Step 5: Remove unused imports**

Remove `reportUnplayable` import from `../../lib/playlist.js` if it's no longer used.

**Step 6: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 7: Commit**

```bash
git add packages/web/src/routes/_app/index.tsx
git commit -m "feat(web): replace YoutubePlayer with AudioPlayer in dashboard"
```

---

### Task 13: Update useRealtimeQueue for audio events

**Files:**
- Modify: `packages/web/src/hooks/useRealtimeQueue.ts`

**Step 1: Add audio event listeners**

In `packages/web/src/hooks/useRealtimeQueue.ts`, add listeners for the new audio events. These should invalidate the `now-playing` query when audio finishes (to trigger UI update for next song).

Inside the `useEffect`, add these handlers:

```typescript
    function onAudioFinished(): void {
      queryClient.invalidateQueries({ queryKey: ["now-playing"] });
      queryClient.invalidateQueries({ queryKey: ["playlist", "today"] });
    }

    function onAudioError(_payload: { message: string }): void {
      queryClient.invalidateQueries({ queryKey: ["now-playing"] });
    }
```

Register them:

```typescript
    socket.on(SocketEvent.AUDIO_FINISHED, onAudioFinished);
    socket.on(SocketEvent.AUDIO_ERROR, onAudioError);
```

And unregister in cleanup:

```typescript
    return () => {
      // ... existing off() calls ...
      socket.off(SocketEvent.AUDIO_FINISHED, onAudioFinished);
      socket.off(SocketEvent.AUDIO_ERROR, onAudioError);
    };
```

**Step 2: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 3: Commit**

```bash
git add packages/web/src/hooks/useRealtimeQueue.ts
git commit -m "feat(web): add audio:finished and audio:error listeners to realtime hook"
```

---

### Task 14: Update .env.example and documentation

**Files:**
- Modify: `.env.example`

**Step 1: Add audio streaming env vars to `.env.example`**

Add at the bottom of `.env.example`:

```bash
# ── Audio Streaming (optional) ──────────────────────────────
# Path to yt-dlp binary (default: uses PATH)
# YT_DLP_PATH=yt-dlp
# Path to ffmpeg binary (default: uses PATH)
# FFMPEG_PATH=ffmpeg
# Opus encoding bitrate in bps (default: 128000)
# AUDIO_STREAM_BITRATE=128000
```

**Step 2: Commit**

```bash
git add .env.example
git commit -m "docs: add audio streaming env vars to .env.example"
```

---

### Task 15: Manual integration test

**No files changed — verification only.**

**Step 1: Verify system dependencies**

Run:

```bash
which yt-dlp && yt-dlp --version
which ffmpeg && ffmpeg -version 2>&1 | head -1
```

Expected: Both binaries found and version printed.

**Step 2: Start both servers**

Run: `pnpm dev`

Expected: Both servers start without errors.

**Step 3: Test yt-dlp extraction manually**

Run:

```bash
yt-dlp --get-url -f bestaudio "https://www.youtube.com/watch?v=dQw4w9WgXcQ"
```

Expected: A long googlevideo.com URL is printed.

**Step 4: Test FFmpeg pipeline manually**

Using the URL from step 3:

```bash
ffmpeg -re -i "PASTE_URL_HERE" -ar 48000 -ac 2 -c:a libopus -b:a 128000 -f ogg pipe:1 | head -c 1000 | wc -c
```

Expected: Outputs approximately 1000 bytes (confirming FFmpeg can read the URL and output Ogg Opus).

**Step 5: Test in browser**

1. Open `http://localhost:3000` in the browser
2. Add a YouTube song via `/add`
3. Verify the dashboard shows the AudioPlayer component (thumbnail with progress bar)
4. Verify audio starts playing after ~500ms of buffering
5. Verify the progress bar advances
6. Verify volume slider works
7. Wait for song to end — verify next song auto-advances

**Step 6: Test embedding-blocked video**

Find a video that blocks embedding (e.g., some music videos) and add it. Verify it plays successfully through the new player (previously would have shown an error with react-youtube).

**Step 7: Type-check everything**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

---

### Task 16: Remove react-youtube dependency (cleanup)

**Files:**
- Modify: `packages/web/package.json`
- Delete: `packages/web/src/components/YoutubePlayer.tsx`

**Step 1: Remove react-youtube package**

Run:

```bash
pnpm --filter @music-player/web remove react-youtube
```

**Step 2: Delete the old YoutubePlayer component**

Verify no other files import `YoutubePlayer`:

```bash
grep -r "YoutubePlayer" packages/web/src/ --include="*.ts" --include="*.tsx"
```

Expected: No matches (if there are matches, update those files first).

Then delete:

```bash
rm packages/web/src/components/YoutubePlayer.tsx
```

**Step 3: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 4: Commit**

```bash
git add -A
git commit -m "chore(web): remove react-youtube dependency and YoutubePlayer component"
```

---

## Summary of All Tasks

| # | Task | Package | Type |
|---|------|---------|------|
| 1 | Add shared types and constants | shared | Types |
| 2 | Create yt-dlp extraction module | server | Backend |
| 3 | Create FFmpeg pipeline module | server | Backend |
| 4 | Create stream session manager | server | Backend |
| 5 | Integrate with now-playing flow | server | Backend |
| 6 | Add server-side auto-advance | server | Backend |
| 7 | Add graceful shutdown | server | Backend |
| 8 | Install ogg-opus-decoder | web | Setup |
| 9 | Create audio player hook | web | Frontend |
| 10 | Create audio stream Socket.IO hook | web | Frontend |
| 11 | Create AudioPlayer component | web | Frontend |
| 12 | Replace YoutubePlayer in dashboard | web | Frontend |
| 13 | Update useRealtimeQueue for audio events | web | Frontend |
| 14 | Update .env.example | root | Docs |
| 15 | Manual integration test | all | Verify |
| 16 | Remove react-youtube (cleanup) | web | Cleanup |

## Key Files Created/Modified

**New files:**
- `packages/server/src/lib/yt-dlp.ts`
- `packages/server/src/lib/ffmpeg-pipeline.ts`
- `packages/server/src/lib/stream-session.ts`
- `packages/server/src/lib/audio-advance.ts`
- `packages/web/src/hooks/useAudioPlayer.ts`
- `packages/web/src/hooks/useAudioStream.ts`
- `packages/web/src/components/AudioPlayer.tsx`

**Modified files:**
- `packages/shared/src/types.ts`
- `packages/shared/src/constants.ts`
- `packages/server/src/lib/broadcast.ts`
- `packages/server/src/lib/now-playing.ts`
- `packages/server/src/routes/internal.ts`
- `packages/server/src/index.ts`
- `packages/web/src/routes/_app/index.tsx`
- `packages/web/src/hooks/useRealtimeQueue.ts`
- `.env.example`

**Deleted files:**
- `packages/web/src/components/YoutubePlayer.tsx`

**Removed dependencies:**
- `react-youtube` from `@music-player/web`

**Added dependencies:**
- `ogg-opus-decoder` to `@music-player/web`
