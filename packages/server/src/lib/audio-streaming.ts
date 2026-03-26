import type { AudioStreamInfo } from "@music-player/shared";
import {
  AUDIO_LOOKAHEAD_BUDGET_S,
  AUDIO_STREAM_BITRATE,
  FFMPEG_MAX_RETRIES,
} from "@music-player/shared";
import { handleAudioFinished } from "./audio-advance.js";
import { getStreamStartedAt, pushAudioChunk, resetStreamState } from "./audio-clients.js";
import { extractWithRetry } from "./audio-extraction.js";
import { broadcastAudioFinished, broadcastAudioReady } from "./broadcast.js";
import type { FfmpegPipeline } from "./ffmpeg-pipeline.js";
import { createFfmpegPipeline } from "./ffmpeg-pipeline.js";

export interface ActiveSessionRef {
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
  retryCount: number;
}

export interface StreamAudioCallbacks {
  getActiveSession: () => ActiveSessionRef | null;
  stopAudio: () => void;
  refreshAutoAdvancePrefetchFromDb: (currentYoutubeId: string, requestId: number) => Promise<void>;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function streamAudioChunks(
  pipeline: FfmpegPipeline,
  youtubeId: string,
  info: AudioStreamInfo,
  seekSeconds: number,
  requestId: number,
  callbacks: StreamAudioCallbacks,
): Promise<void> {
  const bitrateFromEnv = process.env.AUDIO_STREAM_BITRATE
    ? parseInt(process.env.AUDIO_STREAM_BITRATE, 10)
    : NaN;
  const bytesPerSecond = (Number.isNaN(bitrateFromEnv) ? AUDIO_STREAM_BITRATE : bitrateFromEnv) / 8;
  let bytesSent = 0;
  const loopStartTime = Date.now();

  try {
    for await (const value of pipeline.stdout) {
      // Only broadcast if this is still the active session
      const session = callbacks.getActiveSession();
      if (!session || session.requestId !== requestId || session.youtubeId !== youtubeId) {
        break;
      }

      const { prebufferReady } = pushAudioChunk(value);
      bytesSent += value.byteLength;

      // When server-side prebuffer completes, re-broadcast AUDIO_READY
      // with the startedAt timestamp so clients know the playback origin.
      if (prebufferReady) {
        const startedAt = getStreamStartedAt();
        const logicalStartedAt =
          startedAt !== null ? Math.max(0, startedAt - seekSeconds * 1000) : null;
        broadcastAudioReady({ ...info, startedAt: logicalStartedAt });

        void callbacks.refreshAutoAdvancePrefetchFromDb(youtubeId, requestId);
      }

      // Lookahead throttle: sleep when output is too far ahead of real-time.
      // This lets the client build a buffer (up to AUDIO_LOOKAHEAD_BUDGET_S)
      // without unbounded memory growth on long content.
      const audioSecondsSent = bytesSent / bytesPerSecond;
      const wallSecondsElapsed = (Date.now() - loopStartTime) / 1000;
      const aheadSeconds = audioSecondsSent - wallSecondsElapsed;

      if (aheadSeconds > AUDIO_LOOKAHEAD_BUDGET_S) {
        const sleepMs = (aheadSeconds - AUDIO_LOOKAHEAD_BUDGET_S) * 1000;
        await sleep(sleepMs);
      }
    }
  } catch (error) {
    console.error(`[stream] Error reading FFmpeg stdout for ${youtubeId}:`, error);
  }

  // FFmpeg exited — check if it was premature
  const exitCode = await pipeline.exited;

  // Without -re, FFmpeg finishes outputting data ahead of real-time playback.
  // Wait for the remaining buffered lookahead so auto-advance aligns with
  // when the client actually finishes playing the song.
  if (exitCode === 0 && bytesSent > 0) {
    const audioSecondsSent = bytesSent / bytesPerSecond;
    const wallSecondsElapsed = (Date.now() - loopStartTime) / 1000;
    const remainingPlaybackMs = (audioSecondsSent - wallSecondsElapsed) * 1000;

    if (remainingPlaybackMs > 0) {
      console.log(
        `[stream] FFmpeg finished for ${youtubeId}, waiting ${(remainingPlaybackMs / 1000).toFixed(1)}s for client playback to catch up`,
      );
      await sleep(remainingPlaybackMs);
    }
  }

  // Only handle if this is still the active session (may have been skipped during wait)
  const session = callbacks.getActiveSession();
  if (!session || session.requestId !== requestId || session.youtubeId !== youtubeId) {
    return;
  }

  // Diagnostic: log elapsed vs expected duration to detect truncation
  const streamStart = getStreamStartedAt();
  const elapsedMs = streamStart ? Date.now() - streamStart : 0;
  const elapsedSec = (elapsedMs / 1000 + session.seekSeconds).toFixed(1);
  const expectedSec = session.durationSeconds?.toFixed(1) ?? "unknown";
  const gap =
    session.durationSeconds != null
      ? (session.durationSeconds - (elapsedMs / 1000 + session.seekSeconds)).toFixed(1)
      : "n/a";
  console.log(
    `[stream] FFmpeg exited for ${youtubeId}: code=${exitCode}, elapsed=${elapsedSec}s, expected=${expectedSec}s, gap=${gap}s`,
  );

  if (exitCode !== 0 && session.retryCount < FFMPEG_MAX_RETRIES) {
    // Calculate elapsed position BEFORE resetting clients (so we can resume)
    const startedAt = getStreamStartedAt();
    const elapsedSeconds = startedAt
      ? Math.max(0, (Date.now() - startedAt) / 1000) + session.seekSeconds
      : session.seekSeconds;

    session.retryCount++;
    console.log(
      `[stream] FFmpeg exited with code ${exitCode} for ${youtubeId}, retrying (${session.retryCount}/${FFMPEG_MAX_RETRIES}) from ${elapsedSeconds.toFixed(1)}s`,
    );

    // Reset stream state (Ogg headers, prebuffer) so the new FFmpeg
    // stream starts clean. HTTP connections stay alive — new headers
    // flow through the existing connection.
    resetStreamState();

    try {
      const { url } = await extractWithRetry(youtubeId);
      const retryRemainingSeconds =
        session.durationSeconds != null
          ? Math.max(0, session.durationSeconds - elapsedSeconds)
          : undefined;
      const newPipeline = createFfmpegPipeline(url, elapsedSeconds, retryRemainingSeconds);
      session.pipeline = newPipeline;
      session.sourceUrl = url;
      session.streamId = `audio-${crypto.randomUUID()}`;
      session.format = newPipeline.format;
      session.mimeType = newPipeline.mimeType;
      session.seekSeconds = elapsedSeconds;

      // Re-broadcast so clients know a new stream is starting
      const retryInfo: AudioStreamInfo = {
        youtubeId: session.youtubeId,
        title: session.title,
        thumbnailUrl: session.thumbnailUrl,
        durationSeconds: session.durationSeconds,
        streamId: session.streamId,
        format: session.format,
        mimeType: session.mimeType,
        startedAt: null,
      };

      void streamAudioChunks(
        newPipeline,
        youtubeId,
        retryInfo,
        elapsedSeconds,
        requestId,
        callbacks,
      );
      return;
    } catch (retryError) {
      console.error(`[stream] Retry extraction failed for ${youtubeId}:`, retryError);
    }
  }

  // Stream finished (either normally or after retries exhausted)
  const finalSession = callbacks.getActiveSession();
  if (finalSession?.requestId === requestId && finalSession.youtubeId === youtubeId) {
    const wasNormalExit = exitCode === 0;
    callbacks.stopAudio();
    broadcastAudioFinished();

    // Trigger server-side auto-advance for normal completion
    if (wasNormalExit) {
      handleAudioFinished().catch((err) =>
        console.error("[stream] handleAudioFinished threw:", err),
      );
    }
  }
}
