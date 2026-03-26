import type { AudioSeekedPayload, AudioStreamInfo, RankedSong } from "@music-player/shared";
import { FFMPEG_GRACE_PERIOD_MS } from "@music-player/shared";
import { getStreamStartedAt, resetStreamState } from "./audio-clients.js";
import { extractWithRetry } from "./audio-extraction.js";
import type { PrefetchedSource, PrefetchState } from "./audio-prefetch.js";
import {
  handleQueueOrderChanged as handleQueueOrderChangedImpl,
  refreshAutoAdvancePrefetchFromDb as refreshAutoAdvancePrefetchFromDbImpl,
} from "./audio-prefetch.js";
import type { ActiveSessionRef } from "./audio-streaming.js";
import { streamAudioChunks } from "./audio-streaming.js";
import { broadcastAudioError, broadcastAudioFinished } from "./broadcast.js";
import type { FfmpegPipeline } from "./ffmpeg-pipeline.js";
import { createFfmpegPipeline } from "./ffmpeg-pipeline.js";
import { isKaraokeModeActive } from "./karaoke-state.js";

// ── Re-exports so existing consumers don't need to change imports ──
export { extractWithRetry, isTransientError } from "./audio-extraction.js";
export { getNextCandidateYoutubeId } from "./audio-prefetch.js";
export type { ActiveSessionRef } from "./audio-streaming.js";

const PREFETCH_SOURCE_MAX_AGE_MS = 6 * 60 * 60 * 1000;

interface ActiveSession {
  requestId: number;
  youtubeId: string;
  title: string;
  thumbnailUrl: string | null;
  durationSeconds: number | null;
  sourceUrl: string;
  streamId: string;
  format: AudioStreamInfo["format"];
  mimeType: string;
  seekSeconds: number;
  pipeline: FfmpegPipeline;
  startedAt: number;
  retryCount: number;
}

interface PausedSession {
  youtubeId: string;
  title: string;
  thumbnailUrl: string | null;
  durationSeconds: number | null;
  sourceUrl: string;
  format: AudioStreamInfo["format"];
  mimeType: string;
  pausedAtSeconds: number;
}

let activeSession: ActiveSession | null = null;
let pausedSession: PausedSession | null = null;
let gracePeriodTimer: ReturnType<typeof setTimeout> | null = null;
let latestPlayRequestId = 0;
let processingRequestId: number | null = null;
let seekEventVersion = 0;

let prefetchedAutoAdvanceSource: PrefetchedSource | null = null;
let prefetchGeneration = 0;
let nextAutoAdvanceCandidateYoutubeId: string | null = null;

/**
 * Resolves when the last killed FFmpeg process has fully exited.
 * Awaited by startAudioSession before spawning yt-dlp so a dead
 * PID cannot be reused and receive a stale SIGTERM.
 */
let pendingCleanup: Promise<void> | null = null;

// ── State accessors for extracted modules ────────────────────────────

function hasFreshPrefetchedSource(youtubeId: string): boolean {
  if (!prefetchedAutoAdvanceSource || prefetchedAutoAdvanceSource.youtubeId !== youtubeId) {
    return false;
  }

  const ageMs = Date.now() - prefetchedAutoAdvanceSource.fetchedAtMs;
  if (ageMs > PREFETCH_SOURCE_MAX_AGE_MS) {
    console.log(`[prefetch] Cache expired for ${youtubeId} (age=${Math.round(ageMs / 1000)}s)`);
    prefetchedAutoAdvanceSource = null;
    return false;
  }

  return true;
}

const prefetchState: PrefetchState = {
  getActiveSession: () => activeSession,
  getPrefetchedAutoAdvanceSource: () => prefetchedAutoAdvanceSource,
  setPrefetchedAutoAdvanceSource: (source) => {
    prefetchedAutoAdvanceSource = source;
  },
  getPrefetchGeneration: () => prefetchGeneration,
  incrementPrefetchGeneration: () => {
    prefetchGeneration += 1;
  },
  getNextAutoAdvanceCandidateYoutubeId: () => nextAutoAdvanceCandidateYoutubeId,
  setNextAutoAdvanceCandidateYoutubeId: (id) => {
    nextAutoAdvanceCandidateYoutubeId = id;
  },
  hasFreshPrefetchedSource,
};

const streamCallbacks = {
  getActiveSession: (): ActiveSessionRef | null => activeSession,
  stopAudio: () => stopAudio(),
  refreshAutoAdvancePrefetchFromDb: (currentYoutubeId: string, requestId: number) =>
    refreshAutoAdvancePrefetchFromDbImpl(currentYoutubeId, requestId, prefetchState),
};

// ── Public API ───────────────────────────────────────────────────────

/**
 * Start streaming audio for a YouTube video.
 * Kills any existing session first.
 */
export async function playAudio(
  youtubeId: string,
  title: string,
  thumbnailUrl: string | null,
  durationSeconds: number | null,
  sourceUrlOverride?: string,
): Promise<void> {
  // Never dispatch FFmpeg audio when karaoke video pipeline drives playback
  if (isKaraokeModeActive()) {
    console.log(`[stream] Skipping playAudio for ${youtubeId}: karaoke mode active`);
    return;
  }

  // Use prefetched source if no override provided and prefetch matches
  const effectiveSourceUrl = sourceUrlOverride ?? consumePrefetchedAutoAdvanceSource(youtubeId);

  pausedSession = null;
  prefetchedAutoAdvanceSource = null;
  nextAutoAdvanceCandidateYoutubeId = null;

  latestPlayRequestId += 1;
  const requestId = latestPlayRequestId;
  processingRequestId = requestId;

  await startAudioSession(
    youtubeId,
    title,
    thumbnailUrl,
    durationSeconds,
    0,
    requestId,
    effectiveSourceUrl,
  );
}

function createStreamId(): string {
  return `audio-${crypto.randomUUID()}`;
}

async function startAudioSession(
  youtubeId: string,
  title: string,
  thumbnailUrl: string | null,
  durationSeconds: number | null,
  seekSeconds: number,
  requestId: number,
  sourceUrlOverride?: string,
): Promise<boolean> {
  if (requestId !== latestPlayRequestId) {
    console.log(`[stream] Ignoring stale start request ${requestId}`);
    return false;
  }

  // Stop existing session
  stopAudio();

  // Wait for FFmpeg process to fully exit before spawning yt-dlp.
  // Without this, a dead PID could be reused by yt-dlp and receive
  // the stale SIGTERM intended for the old FFmpeg process.
  if (pendingCleanup) {
    console.log("[stream] Waiting for FFmpeg process cleanup...");
    await pendingCleanup;
    pendingCleanup = null;
    console.log("[stream] FFmpeg cleanup complete");
  }

  if (requestId !== latestPlayRequestId) {
    console.log(`[stream] Request ${requestId} superseded before extraction`);
    return false;
  }

  console.log(`[stream] Starting audio for ${youtubeId}: ${title} (seek=${seekSeconds}s)`);

  try {
    const sourceUrl = sourceUrlOverride ?? (await extractWithRetry(youtubeId)).url;

    if (requestId !== latestPlayRequestId) {
      console.log(`[stream] Request ${requestId} superseded after extraction`);
      return false;
    }

    const remainingSeconds =
      durationSeconds != null ? Math.max(0, durationSeconds - seekSeconds) : undefined;
    const pipeline = createFfmpegPipeline(sourceUrl, seekSeconds, remainingSeconds);

    if (requestId !== latestPlayRequestId) {
      pipeline.kill();
      console.log(`[stream] Request ${requestId} superseded after pipeline spawn`);
      return false;
    }

    activeSession = {
      requestId,
      youtubeId,
      title,
      thumbnailUrl,
      durationSeconds,
      sourceUrl,
      streamId: createStreamId(),
      format: pipeline.format,
      mimeType: pipeline.mimeType,
      seekSeconds,
      pipeline,
      startedAt: Date.now(),
      retryCount: 0,
    };

    const info: AudioStreamInfo = {
      youtubeId,
      title,
      thumbnailUrl,
      durationSeconds,
      streamId: activeSession.streamId,
      format: activeSession.format,
      mimeType: activeSession.mimeType,
      startedAt: null, // Set once server-side prebuffer completes
    };

    // Start reading and broadcasting audio chunks
    void streamAudioChunks(pipeline, youtubeId, info, seekSeconds, requestId, streamCallbacks);

    // Set up grace period timer to force-kill if song runs too long
    if (durationSeconds) {
      const remainingSeconds = Math.max(0, durationSeconds - seekSeconds);
      const timeout = remainingSeconds * 1000 + FFMPEG_GRACE_PERIOD_MS;
      gracePeriodTimer = setTimeout(() => {
        if (activeSession?.youtubeId === youtubeId) {
          console.log(`[stream] Grace period expired for ${youtubeId}, stopping`);
          stopAudio();
          broadcastAudioFinished();
        }
      }, timeout);
    }

    void refreshAutoAdvancePrefetchFromDbImpl(youtubeId, requestId, prefetchState);

    return true;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown extraction error";
    console.error(`[stream] Failed to start audio for ${youtubeId}:`, message);
    if (requestId === latestPlayRequestId) {
      broadcastAudioError(message);
    }
    return false;
  } finally {
    if (processingRequestId === requestId) {
      processingRequestId = null;
    }
  }
}

/**
 * Stop the current audio session and clean up.
 * Only sends SIGTERM if the FFmpeg process is still alive (prevents
 * sending a signal to a reused PID).
 *
 * HTTP client connections are NEVER closed here — only the stream state
 * (Ogg headers, prebuffer, flush pool) is reset. This keeps the single
 * persistent HTTP connection alive so the next stream's data flows
 * through it without reconnection.
 */
export function stopAudio(clearPaused = true): void {
  if (clearPaused) {
    pausedSession = null;
  }

  if (gracePeriodTimer) {
    clearTimeout(gracePeriodTimer);
    gracePeriodTimer = null;
  }

  if (activeSession) {
    const session = activeSession;
    const pid = session.pipeline.process.pid;
    const exitCode = session.pipeline.process.exitCode;
    console.log(
      `[stream] Stopping audio for ${session.youtubeId} (pid=${pid}, exitCode=${exitCode})`,
    );

    if (exitCode === null) {
      // Process still alive — kill it and track exit
      session.pipeline.kill();
      pendingCleanup = session.pipeline.exited.then(() => {}).catch(() => {});
    } else {
      // Process already dead — do NOT send SIGTERM (PID may be reused)
      console.log(`[stream] FFmpeg already exited (code=${exitCode}), skipping kill`);
    }

    activeSession = null;
    resetStreamState();
  }
}

export function consumePrefetchedAutoAdvanceSource(youtubeId: string): string | undefined {
  if (!hasFreshPrefetchedSource(youtubeId) || !prefetchedAutoAdvanceSource) {
    return undefined;
  }

  const sourceUrl = prefetchedAutoAdvanceSource.sourceUrl;
  prefetchedAutoAdvanceSource = null;
  return sourceUrl;
}

export function handleQueueOrderChanged(rankedSongs: RankedSong[]): void {
  // Skip audio prefetch when karaoke video pipeline drives playback
  if (isKaraokeModeActive()) return;
  handleQueueOrderChangedImpl(rankedSongs, prefetchState);
}

export function pauseAudio(): { youtubeId: string; pausedAtSeconds: number } | null {
  if (!activeSession) return null;

  const startedAt = getStreamStartedAt();
  const elapsedSinceResumeSeconds = startedAt ? Math.max(0, (Date.now() - startedAt) / 1000) : 0;
  const elapsedSeconds = elapsedSinceResumeSeconds + activeSession.seekSeconds;
  const boundedPausedSeconds = activeSession.durationSeconds
    ? Math.min(elapsedSeconds, activeSession.durationSeconds)
    : elapsedSeconds;

  pausedSession = {
    youtubeId: activeSession.youtubeId,
    title: activeSession.title,
    thumbnailUrl: activeSession.thumbnailUrl,
    durationSeconds: activeSession.durationSeconds,
    sourceUrl: activeSession.sourceUrl,
    format: activeSession.format,
    mimeType: activeSession.mimeType,
    pausedAtSeconds: boundedPausedSeconds,
  };

  stopAudio(false);

  return {
    youtubeId: pausedSession.youtubeId,
    pausedAtSeconds: pausedSession.pausedAtSeconds,
  };
}

export async function resumeAudio(): Promise<{
  youtubeId: string;
  pausedAtSeconds: number;
} | null> {
  if (!pausedSession) return null;

  const snapshot = pausedSession;
  pausedSession = null;

  latestPlayRequestId += 1;
  const requestId = latestPlayRequestId;
  processingRequestId = requestId;

  const resumed = await startAudioSession(
    snapshot.youtubeId,
    snapshot.title,
    snapshot.thumbnailUrl,
    snapshot.durationSeconds,
    snapshot.pausedAtSeconds,
    requestId,
    snapshot.sourceUrl,
  );

  if (!resumed) {
    return null;
  }

  return { youtubeId: snapshot.youtubeId, pausedAtSeconds: snapshot.pausedAtSeconds };
}

export async function seekAudio(seekSeconds: number): Promise<AudioSeekedPayload | null> {
  if (pausedSession) {
    const boundedSeek = pausedSession.durationSeconds
      ? Math.min(seekSeconds, pausedSession.durationSeconds)
      : seekSeconds;
    pausedSession = {
      ...pausedSession,
      pausedAtSeconds: boundedSeek,
    };

    seekEventVersion += 1;
    return {
      youtubeId: pausedSession.youtubeId,
      seekSeconds: boundedSeek,
      startedAtMs: Date.now() - boundedSeek * 1000,
      version: seekEventVersion,
      pausedAtSeconds: boundedSeek,
    };
  }

  if (!activeSession) {
    return null;
  }

  const snapshot = activeSession;
  const boundedSeek = snapshot.durationSeconds
    ? Math.min(seekSeconds, snapshot.durationSeconds)
    : seekSeconds;

  latestPlayRequestId += 1;
  const requestId = latestPlayRequestId;
  processingRequestId = requestId;

  const started = await startAudioSession(
    snapshot.youtubeId,
    snapshot.title,
    snapshot.thumbnailUrl,
    snapshot.durationSeconds,
    boundedSeek,
    requestId,
    snapshot.sourceUrl,
  );

  if (!started || activeSession?.requestId !== requestId) {
    return null;
  }

  seekEventVersion += 1;

  return {
    youtubeId: snapshot.youtubeId,
    seekSeconds: boundedSeek,
    startedAtMs: Date.now() - boundedSeek * 1000,
    version: seekEventVersion,
    streamId: activeSession.streamId,
    format: activeSession.format,
    mimeType: activeSession.mimeType,
  };
}

export function getPausedStreamInfo(): PausedSession | null {
  return pausedSession;
}

export function isAudioProcessing(): boolean {
  return processingRequestId !== null || (activeSession !== null && getStreamStartedAt() === null);
}

/**
 * Get the source URL of the currently active session.
 * Used to reuse the already-extracted URL on replay.
 */
export function getActiveSourceUrl(): string | null {
  return activeSession?.sourceUrl ?? null;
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

  const startedAt = getStreamStartedAt();
  const logicalStartedAt =
    startedAt !== null ? Math.max(0, startedAt - activeSession.seekSeconds * 1000) : null;

  return {
    youtubeId: activeSession.youtubeId,
    title: activeSession.title,
    thumbnailUrl: activeSession.thumbnailUrl,
    durationSeconds: activeSession.durationSeconds,
    streamId: activeSession.streamId,
    format: activeSession.format,
    mimeType: activeSession.mimeType,
    startedAt: logicalStartedAt,
  };
}

/**
 * Returns the elapsed seek position of the active audio session in seconds,
 * accounting for wall-clock time since the session started.
 * Returns 0 if no session is active.
 */
export function getActiveSeekSeconds(): number {
  if (!activeSession) return 0;
  const elapsed = (Date.now() - activeSession.startedAt) / 1000;
  return activeSession.seekSeconds + elapsed;
}
