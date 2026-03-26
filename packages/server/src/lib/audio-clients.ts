/**
 * Registry of connected HTTP streaming clients for native audio chunks.
 *
 * Clients receive a dedicated chunked HTTP response and the browser's native
 * audio engine handles buffering + decode. Unlike the old Ogg/Opus pipeline,
 * we do not replay codec headers or keep one immortal connection across seeks.
 */

import {
  AUDIO_FLUSH_INTERVAL_MS,
  AUDIO_PREBUFFER_MS,
  AUDIO_STREAM_BITRATE,
} from "@music-player/shared";

type StreamController = ReadableStreamDefaultController<Uint8Array>;

const clients = new Set<StreamController>();
const clientByKey = new Map<string, StreamController>();
const clientKeyByController = new Map<StreamController, string>();

let prebufferQueue: Uint8Array[] = [];
let prebufferDone = false;
let prebufferStartTime = 0;
let streamStartedAt: number | null = null;

let startupBurst: Uint8Array | null = null;
let startupBurstExpiresAt = 0;

let flushPool: Uint8Array[] = [];
let flushTimer: ReturnType<typeof setInterval> | null = null;

/**
 * Replay buffer: accumulates ALL audio data sent to clients so that
 * late-joining clients (e.g. hard refresh mid-song) can receive audio
 * from the current playback position even after FFmpeg has finished
 * outputting ahead of real-time.
 *
 * Uses a chunked array (O(1) append) instead of a single merged buffer
 * to avoid O(n) copies on every 25ms flush that would cause GC pressure
 * and event-loop stalls on longer songs.
 */
let replayChunks: Uint8Array[] = [];
let replayTotalBytes = 0;

function unregisterClient(controller: StreamController): void {
  clients.delete(controller);

  const clientKey = clientKeyByController.get(controller);
  if (clientKey) {
    if (clientByKey.get(clientKey) === controller) {
      clientByKey.delete(clientKey);
    }
    clientKeyByController.delete(controller);
  }
}

function closeAllControllers(): void {
  for (const controller of clients) {
    try {
      controller.close();
    } catch {
      // Already closed
    }
  }

  clients.clear();
  clientByKey.clear();
  clientKeyByController.clear();
}

/** Register a new HTTP streaming client. */
export function addAudioClient(controller: StreamController, clientKey?: string): void {
  if (clientKey) {
    const previous = clientByKey.get(clientKey);
    if (previous && previous !== controller) {
      try {
        previous.close();
      } catch {
        // Already closed
      }
      unregisterClient(previous);
    }

    clientByKey.set(clientKey, controller);
    clientKeyByController.set(controller, clientKey);
  }

  // Send catchup data to the new client so they can start playing immediately.
  // Priority: replay buffer (covers mid-song join after FFmpeg finishes) > startup burst.
  const catchup = getLateJoinCatchup();
  if (catchup) {
    try {
      controller.enqueue(catchup);
    } catch {
      return;
    }
  } else if (startupBurst && Date.now() <= startupBurstExpiresAt) {
    try {
      controller.enqueue(startupBurst);
    } catch {
      return;
    }
  }

  clients.add(controller);
  console.log(
    `[audio-clients] Client connected (${clients.size} total)${clientKey ? ` key=${clientKey}` : ""}${catchup ? ` replay=${(catchup.byteLength / 1024).toFixed(0)}KB` : ""}`,
  );
}

/** Remove a disconnected HTTP streaming client. */
export function removeAudioClient(controller: StreamController): void {
  const clientKey = clientKeyByController.get(controller);
  unregisterClient(controller);
  console.log(
    `[audio-clients] Client disconnected (${clients.size} total)${clientKey ? ` key=${clientKey}` : ""}`,
  );
}

function appendToReplayBuffer(chunk: Uint8Array): void {
  replayChunks.push(chunk);
  replayTotalBytes += chunk.byteLength;
}

/**
 * Get audio data for a late-joining client, sliced from the current
 * playback position. The client compensates for decode startup delay
 * by seeking forward after playback begins.
 *
 * Merges only the tail of the chunked replay buffer on demand (rare —
 * only when a late joiner connects), keeping the hot path (append) O(1).
 */
function getLateJoinCatchup(): Uint8Array | null {
  if (replayChunks.length === 0 || !streamStartedAt) return null;

  const bitrateFromEnv = process.env.AUDIO_STREAM_BITRATE
    ? parseInt(process.env.AUDIO_STREAM_BITRATE, 10)
    : NaN;
  const bytesPerSecond = (Number.isNaN(bitrateFromEnv) ? AUDIO_STREAM_BITRATE : bitrateFromEnv) / 8;

  const elapsedSeconds = (Date.now() - streamStartedAt) / 1000;
  const targetOffset = Math.min(Math.floor(elapsedSeconds * bytesPerSecond), replayTotalBytes);
  const tailSize = replayTotalBytes - targetOffset;
  if (tailSize <= 0) return null;

  // Walk chunks to find the one containing targetOffset
  let cumulative = 0;
  let startIdx = 0;
  let offsetInChunk = 0;
  for (let i = 0; i < replayChunks.length; i++) {
    const chunk = replayChunks[i] as Uint8Array;
    if (cumulative + chunk.byteLength > targetOffset) {
      startIdx = i;
      offsetInChunk = targetOffset - cumulative;
      break;
    }
    cumulative += chunk.byteLength;
  }

  // Merge from startIdx onward into a single buffer for the late joiner
  const result = new Uint8Array(tailSize);
  let pos = 0;
  for (let i = startIdx; i < replayChunks.length; i++) {
    const chunk = replayChunks[i] as Uint8Array;
    const src = i === startIdx ? chunk.subarray(offsetInChunk) : chunk;
    result.set(src, pos);
    pos += src.byteLength;
  }

  return result;
}

function broadcastToClients(chunk: Uint8Array): void {
  appendToReplayBuffer(chunk);

  for (const controller of clients) {
    try {
      controller.enqueue(chunk);
    } catch {
      unregisterClient(controller);
    }
  }
}

function coalesceChunks(chunks: Uint8Array[]): Uint8Array {
  if (chunks.length === 1) return chunks[0] as Uint8Array;
  const sink = new Bun.ArrayBufferSink();
  for (const chunk of chunks) {
    sink.write(chunk);
  }
  return new Uint8Array(sink.end() as ArrayBuffer);
}

function flushPoolToClients(): void {
  if (flushPool.length === 0) return;

  const coalesced = coalesceChunks(flushPool);
  flushPool = [];
  broadcastToClients(coalesced);
}

function startFlushTimer(): void {
  if (flushTimer) return;
  flushTimer = setInterval(flushPoolToClients, AUDIO_FLUSH_INTERVAL_MS);
}

function stopFlushTimer(drain = true): void {
  if (flushTimer) {
    clearInterval(flushTimer);
    flushTimer = null;
  }

  if (drain) {
    flushPoolToClients();
  } else {
    flushPool = [];
  }
}

export interface PushChunkResult {
  prebufferReady: boolean;
}

export function pushAudioChunk(chunk: Uint8Array): PushChunkResult {
  if (!prebufferDone) {
    prebufferQueue.push(chunk);

    if (prebufferStartTime === 0) {
      prebufferStartTime = Date.now();
    }

    if (Date.now() - prebufferStartTime >= AUDIO_PREBUFFER_MS) {
      prebufferDone = true;
      streamStartedAt = Date.now();

      startupBurst = coalesceChunks(prebufferQueue);
      startupBurstExpiresAt = streamStartedAt + 3_000;
      prebufferQueue = [];

      console.log(
        `[audio-clients] Prebuffer ready (${AUDIO_PREBUFFER_MS}ms) — broadcasting to ${clients.size} clients`,
      );

      broadcastToClients(startupBurst);
      startFlushTimer();
      return { prebufferReady: true };
    }

    return { prebufferReady: false };
  }

  flushPool.push(chunk);
  startFlushTimer();
  return { prebufferReady: false };
}

export function getStreamStartedAt(): number | null {
  return streamStartedAt;
}

export function resetStreamState(): void {
  stopFlushTimer(false);
  closeAllControllers();
  prebufferQueue = [];
  prebufferDone = false;
  prebufferStartTime = 0;
  streamStartedAt = null;
  startupBurst = null;
  startupBurstExpiresAt = 0;
  replayChunks = [];
  replayTotalBytes = 0;
}

export function closeAllAudioClients(): void {
  stopFlushTimer(false);
  closeAllControllers();
  prebufferQueue = [];
  prebufferDone = false;
  prebufferStartTime = 0;
  streamStartedAt = null;
  startupBurst = null;
  startupBurstExpiresAt = 0;
  replayChunks = [];
  replayTotalBytes = 0;
}
