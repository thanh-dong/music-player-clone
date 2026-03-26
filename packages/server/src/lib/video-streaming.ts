import type { VideoReadyPayload } from "@music-player/shared";
import {
  VIDEO_CDN_NEAR_COMPLETE_THRESHOLD,
  VIDEO_CDN_RECONNECT_MAX_RETRIES,
  VIDEO_CDN_RECONNECT_SEEK_MARGIN_S,
} from "@music-player/shared";
import { broadcastKaraokeDisabled, broadcastVideoReady } from "./broadcast.js";
import db from "./db.js";
import { extractCodecsFromInitSegment } from "./fmp4-codec-detect.js";
import { Fmp4Parser } from "./fmp4-parser.js";
import { isKaraokeModeActive, setKaraokeMode } from "./karaoke-state.js";
import { setAppState } from "./slack-notify.js";
import { pushInitSegment, pushMediaSegment, resetVideoBuffer } from "./video-clients.js";
import type { VideoCodecFamily, VideoPipeline } from "./video-pipeline.js";
import {
  createVideoPipeline,
  extractDirectStreamUrls,
  PreferredCodecUnavailableError,
} from "./video-pipeline.js";
import { consumeVideoPrefetch, resetVideoPrefetch, startVideoPrefetch } from "./video-prefetch.js";

function getCodecString(codecFamily: VideoCodecFamily): string {
  if (codecFamily === "vp9") {
    return 'video/mp4; codecs="vp09.00.31.08, opus"';
  }
  return 'video/mp4; codecs="avc1.640028, mp4a.40.2"';
}

interface VideoSession {
  sessionId: string;
  youtubeId: string;
  pipeline: VideoPipeline;
  parser: Fmp4Parser;
  codecFamily: VideoCodecFamily;
  retryCount: number;
}

let activeSession: VideoSession | null = null;
// Tracks the most recently requested youtubeId to guard against overlapping async calls
let pendingYoutubeId: string | null = null;
// Stored so late-joining sockets can receive video:ready on connect
let lastVideoReadyPayload: VideoReadyPayload | null = null;
// Registered by index.ts to trigger auto-advance when video finishes naturally
let videoFinishedCallback: (() => Promise<void>) | null = null;
/** Safety buffer added after the computed playback end time, accounting for network jitter. */
const VIDEO_ADVANCE_SAFETY_MS = 3_000;
/** Fallback delay when duration is unknown. */
const VIDEO_ADVANCE_FALLBACK_MS = 15_000;

export function registerVideoFinishedCallback(cb: () => Promise<void>): void {
  videoFinishedCallback = cb;
}

export { isKaraokeModeActive };

/** Returns the last video:ready payload if karaoke is active and video is ready, else null. */
export function getVideoReadyPayload(): VideoReadyPayload | null {
  return lastVideoReadyPayload;
}

/** Returns true if a video pipeline is currently active (prebuffering or playing). */
export function isVideoSessionActive(): boolean {
  return activeSession !== null;
}

/** Returns the youtubeId currently being fetched/started, or null. */
export function getPendingYoutubeId(): string | null {
  return pendingYoutubeId;
}

/**
 * Kills the active video pipeline and clears session state without changing karaoke mode.
 * Used by the stop button and error paths — leaves the app in idle karaoke state.
 * Only the toggle routes (admin-karaoke) and the schedule may call disableKaraoke().
 */
export function stopVideoSession(): void {
  pendingYoutubeId = null;
  lastVideoReadyPayload = null;

  const session = activeSession;
  activeSession = null;

  if (session) {
    session.pipeline.kill();
    session.parser.reset();
  }

  resetVideoBuffer();
  resetVideoPrefetch();
}

/**
 * Enable karaoke mode. Persists to DB. If a youtubeId is provided, starts the video
 * pipeline immediately. If omitted (standby/idle), just sets the mode flag — the video
 * pipeline will start via onSongChanged when a song is manually played.
 * No-op if karaoke is already enabled.
 */
export async function enableKaraoke(youtubeId?: string): Promise<void> {
  if (isKaraokeModeActive()) return;

  setKaraokeMode(true);
  setAppState("playback_mode", "karaoke");

  if (!youtubeId) {
    console.log("[video-streaming] Karaoke enabled in standby (no song playing)");
    return;
  }

  console.log(`[video-streaming] Karaoke enabled for ${youtubeId}`);
  pendingYoutubeId = youtubeId;

  try {
    const pipeline = await createVideoPipeline(youtubeId);

    // If a song change arrived while yt-dlp was running, discard this pipeline
    if (pendingYoutubeId !== youtubeId) {
      console.log(`[video-streaming] enableKaraoke superseded for ${youtubeId}, discarding`);
      pipeline.kill();
      return;
    }

    const parser = new Fmp4Parser();
    activeSession = {
      sessionId: pipeline.sessionId,
      youtubeId,
      pipeline,
      parser,
      codecFamily: pipeline.codecFamily,
      retryCount: 0,
    };
    void streamVideoSegments(pipeline, youtubeId, parser);
  } catch (error) {
    if (pendingYoutubeId === youtubeId) {
      if (error instanceof PreferredCodecUnavailableError) {
        console.error(`[video-streaming] Karaoke rejected for ${youtubeId}: ${error.message}`);
      } else {
        console.error("[video-streaming] Failed to start video pipeline:", error);
      }
      // Pipeline failed — stay in idle karaoke (mode unchanged, no DB write)
      activeSession = null;
      pendingYoutubeId = null;
    }
  }
}

/**
 * Disable karaoke mode. Persists to DB, kills the pipeline, and broadcasts
 * karaoke:disabled to all clients.
 * Only called by the toggle (admin-karaoke routes) and the schedule idle-switch.
 */
export function disableKaraoke(): void {
  if (!isKaraokeModeActive()) return;

  setKaraokeMode(false);
  setAppState("playback_mode", "audio");
  pendingYoutubeId = null;
  lastVideoReadyPayload = null;
  console.log("[video-streaming] Karaoke disabled");

  const session = activeSession;
  activeSession = null;

  if (session) {
    session.pipeline.kill();
    session.parser.reset();
  }

  resetVideoBuffer();
  resetVideoPrefetch();
  broadcastKaraokeDisabled();
}

/**
 * Handle pipeline exit: reconnect on CDN disconnect, auto-advance on normal finish.
 * On non-zero exit: if elapsed < VIDEO_CDN_NEAR_COMPLETE_THRESHOLD of duration and retries remain, reconnect with -ss seek.
 * On zero exit (or near-complete): wait for clients to finish, then auto-advance.
 */
async function handlePipelineExit(pipeline: VideoPipeline, youtubeId: string): Promise<void> {
  const exitCode = await pipeline.exited;

  if (!isKaraokeModeActive() || activeSession?.youtubeId !== youtubeId) return;

  console.log(`[video-streaming] FFmpeg exited code=${exitCode} for ${youtubeId}`);

  // Shared state used by both reconnect and auto-advance paths
  const retryCount = activeSession?.retryCount ?? 0;
  const startedAt = lastVideoReadyPayload?.startedAt ?? 0;
  const elapsedS = startedAt > 0 ? (Date.now() - startedAt) / 1000 : 0;
  const durationRow = db
    .prepare("SELECT duration_seconds FROM songs WHERE youtube_id = ?1")
    .get(youtubeId) as { duration_seconds: number | null } | null;
  const durationS = durationRow?.duration_seconds ?? 0;

  // ── Premature exit: reconnect if elapsed is far from expected duration ──
  // Covers both non-zero exits (FFmpeg error) and code-0 exits where FFmpeg
  // treated a CDN connection reset as EOF (logs "Connection reset by peer"
  // then exits cleanly).
  const isPremature = durationS > 0 && elapsedS < durationS * VIDEO_CDN_NEAR_COMPLETE_THRESHOLD;

  if (isPremature) {
    if (retryCount >= VIDEO_CDN_RECONNECT_MAX_RETRIES) {
      console.error(
        `[video-streaming] CDN reconnect exhausted (${retryCount}/${VIDEO_CDN_RECONNECT_MAX_RETRIES}), giving up`,
      );
      stopVideoSession();
      return;
    }
    console.log(
      `[video-streaming] Premature exit code=${exitCode} (${Math.round(elapsedS)}s / ${durationS}s), reconnecting`,
    );
    void reconnectPipeline(youtubeId, elapsedS, retryCount);
    return;
  }

  if (exitCode !== 0 && !isPremature) {
    // Near-complete non-zero exit: keyframe imprecision can cause non-zero exit near end
    console.log(
      `[video-streaming] Near-complete exit (${Math.round(elapsedS)}s / ${durationS}s), treating as finished`,
    );
    // Fall through to the normal-exit auto-advance path below
  }

  // ── Normal exit (or near-complete) — auto-advance ───────────────────
  const durationMs = durationS * 1000;

  let advanceDelayMs: number;
  if (startedAt > 0 && durationMs > 0) {
    const expectedEndMs = startedAt + durationMs + VIDEO_ADVANCE_SAFETY_MS;
    advanceDelayMs = Math.max(0, expectedEndMs - Date.now());
  } else {
    advanceDelayMs = VIDEO_ADVANCE_FALLBACK_MS;
  }

  console.log(
    `[video-streaming] Waiting ${Math.round(advanceDelayMs / 1000)}s for clients to finish`,
  );
  activeSession = null;

  await Bun.sleep(advanceDelayMs);

  if (!isKaraokeModeActive() || pendingYoutubeId !== youtubeId) return;

  if (videoFinishedCallback) {
    void videoFinishedCallback();
  } else {
    stopVideoSession();
  }
}

/**
 * Re-extract CDN URLs and restart FFmpeg with -ss seeking to the current position.
 * Clients keep their existing HTTP streams — they stall briefly (~3-5s) while the
 * new pipeline starts, then resume when new segments arrive via broadcastToClients.
 */
async function reconnectPipeline(
  youtubeId: string,
  elapsedS: number,
  previousRetryCount: number,
): Promise<void> {
  const retryNum = previousRetryCount + 1;
  const seekS = Math.max(0, Math.round(elapsedS - VIDEO_CDN_RECONNECT_SEEK_MARGIN_S));

  console.log(
    `[video-streaming] CDN reconnect attempt ${retryNum}/${VIDEO_CDN_RECONNECT_MAX_RETRIES} at position ${seekS}s for ${youtubeId}`,
  );

  // Clean up the dead pipeline but keep buffer intact for clients
  const oldSession = activeSession;
  activeSession = null;
  if (oldSession) {
    oldSession.pipeline.kill();
    oldSession.parser.reset();
  }

  try {
    const { streams, codecFamily } = await extractDirectStreamUrls(
      `https://www.youtube.com/watch?v=${youtubeId}`,
    );

    // Guard: song changed or karaoke disabled while yt-dlp was running
    if (!isKaraokeModeActive() || pendingYoutubeId !== youtubeId) {
      console.log(`[video-streaming] Reconnect aborted (context changed) for ${youtubeId}`);
      return;
    }

    const pipeline = await createVideoPipeline(youtubeId, { streams, codecFamily }, seekS);

    if (!isKaraokeModeActive() || pendingYoutubeId !== youtubeId) {
      pipeline.kill();
      return;
    }

    const parser = new Fmp4Parser();
    activeSession = {
      sessionId: pipeline.sessionId,
      youtubeId,
      pipeline,
      parser,
      codecFamily,
      retryCount: retryNum,
    };

    // Don't reset the video buffer — clients keep their existing buffered data.
    // New segments will be pushed via broadcastToClients as they arrive.
    // The new init segment from the seeked pipeline will be pushed by
    // streamVideoSegments, and the client SourceBuffer handles re-initialization.
    void streamVideoSegments(pipeline, youtubeId, parser);
  } catch (error) {
    console.error(
      `[video-streaming] Reconnect failed for ${youtubeId} (attempt ${retryNum}):`,
      error,
    );
    // If we still own this song, stop cleanly
    if (isKaraokeModeActive() && pendingYoutubeId === youtubeId) {
      stopVideoSession();
    }
  }
}

/**
 * Read fMP4 segments from the FFmpeg stdout stream and push them to connected clients
 * via the video-clients buffer. Emits video:ready once prebuffering completes.
 * Handles pipeline exit by triggering auto-advance or going idle.
 */
async function streamVideoSegments(
  pipeline: VideoPipeline,
  youtubeId: string,
  parser: Fmp4Parser,
): Promise<void> {
  // Start with the heuristic codec string; overwritten when init segment is parsed
  let detectedCodecsRef = getCodecString(activeSession?.codecFamily ?? "avc1");

  // Wire parser callbacks to video-clients buffer
  parser.onSegment = (type, data) => {
    if (!isKaraokeModeActive() || activeSession?.youtubeId !== youtubeId) return;

    if (type === "init") {
      const initData = new Uint8Array(data);
      pushInitSegment(initData);
      // Parse exact codec from init segment for MSE compatibility
      const detectedCodecs = extractCodecsFromInitSegment(initData);
      console.log(`[video-streaming] Detected codecs: ${detectedCodecs}`);
      detectedCodecsRef = detectedCodecs;
      console.log(`[video-streaming] Init segment received (${data.byteLength} bytes)`);
    } else {
      const { prebufferReady } = pushMediaSegment(new Uint8Array(data));
      if (prebufferReady) {
        const readyPayload: VideoReadyPayload = {
          startedAt: Date.now(),
          seekOffset: 0,
          sessionId: activeSession?.sessionId ?? "",
          codecs: detectedCodecsRef,
        };
        lastVideoReadyPayload = readyPayload;
        broadcastVideoReady(readyPayload);
        console.log(`[video-streaming] video:ready emitted for ${youtubeId}`);

        // Trigger video prefetch for the next song (avoid circular import)
        void import("./broadcast.js")
          .then(({ getRankedSongs }) => {
            startVideoPrefetch(youtubeId, getRankedSongs());
          })
          .catch(() => {});
      }
    }
  };

  // Read FFmpeg stdout and feed chunks to the parser
  try {
    for await (const chunk of pipeline.stdout) {
      if (!isKaraokeModeActive() || activeSession?.youtubeId !== youtubeId) break;
      parser.push(chunk);
    }
  } catch (error) {
    console.error(`[video-streaming] Error reading FFmpeg stdout for ${youtubeId}:`, error);
  }

  void handlePipelineExit(pipeline, youtubeId);
}

/**
 * Called when the now-playing song changes.
 * Kills the old pipeline and starts a new pipeline.
 * If a prefetched pipeline is available, uses it for instant playback.
 */
export async function onSongChanged(youtubeId: string): Promise<void> {
  if (!isKaraokeModeActive()) return;

  console.log(`[video-streaming] Song changed to ${youtubeId}, restarting video pipeline`);
  pendingYoutubeId = youtubeId;
  lastVideoReadyPayload = null;

  const oldSession = activeSession;
  activeSession = null;

  if (oldSession) {
    oldSession.pipeline.kill();
    oldSession.parser.reset();
  }

  resetVideoBuffer();

  // Try to consume a prefetched pipeline
  const consumed = consumeVideoPrefetch(youtubeId);

  // Full prefetch: pipeline still alive — instant playback with live continuation
  if (consumed?.type === "full") {
    pushInitSegment(consumed.initSegment);
    for (const seg of consumed.segments) {
      pushMediaSegment(seg);
    }

    const readyPayload: VideoReadyPayload = {
      startedAt: Date.now(),
      seekOffset: 0,
      sessionId: consumed.pipeline.sessionId,
      codecs: consumed.detectedCodecs,
    };
    lastVideoReadyPayload = readyPayload;
    broadcastVideoReady(readyPayload);
    console.log(`[video-streaming] Instant video:ready from prefetch for ${youtubeId}`);

    consumed.setLiveHandler((type, data) => {
      if (!isKaraokeModeActive() || activeSession?.youtubeId !== youtubeId) return;
      if (type === "init") {
        pushInitSegment(data);
      } else {
        pushMediaSegment(data);
      }
    });

    const parser = new Fmp4Parser();
    activeSession = {
      sessionId: consumed.pipeline.sessionId,
      youtubeId,
      pipeline: consumed.pipeline,
      parser,
      codecFamily: consumed.pipeline.codecFamily,
      retryCount: 0,
    };

    void handlePipelineExit(consumed.pipeline, youtubeId);

    void import("./broadcast.js")
      .then(({ getRankedSongs }) => {
        startVideoPrefetch(youtubeId, getRankedSongs());
      })
      .catch(() => {});

    return;
  }

  // URL-only prefetch: pipeline dead, but CDN URLs cached → skip yt-dlp (~3s faster)
  const prefetchedStreams = consumed?.type === "urls" ? consumed.prefetchedStreams : undefined;
  if (prefetchedStreams) {
    console.log(`[video-streaming] Using cached CDN URLs for ${youtubeId} (skip yt-dlp)`);
  }

  // Create pipeline (with or without cached CDN URLs)
  try {
    const pipeline = await createVideoPipeline(youtubeId, prefetchedStreams);

    // If the user switched songs again while yt-dlp was running, discard this pipeline
    if (pendingYoutubeId !== youtubeId) {
      console.log(`[video-streaming] onSongChanged superseded for ${youtubeId}, discarding`);
      pipeline.kill();
      return;
    }

    const parser = new Fmp4Parser();
    activeSession = {
      sessionId: pipeline.sessionId,
      youtubeId,
      pipeline,
      parser,
      codecFamily: pipeline.codecFamily,
      retryCount: 0,
    };
    void streamVideoSegments(pipeline, youtubeId, parser);
  } catch (error) {
    if (pendingYoutubeId === youtubeId) {
      if (error instanceof PreferredCodecUnavailableError) {
        console.error(`[video-streaming] Karaoke rejected for ${youtubeId}: ${error.message}`);
      } else {
        console.error(
          "[video-streaming] Failed to restart video pipeline after song change:",
          error,
        );
      }
      // Pipeline failed — stay in idle karaoke (mode unchanged)
      activeSession = null;
      pendingYoutubeId = null;
    }
  }
}
