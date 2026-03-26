/**
 * Registry of connected HTTP streaming clients for video segments.
 *
 * Video binary data is sent over dedicated HTTP streams (not Socket.IO)
 * to avoid flooding the Socket.IO connection which carries JSON events.
 *
 * Pattern mirrors audio-clients.ts: each client opens a persistent HTTP
 * connection, and the server pushes fMP4 segments via controller.enqueue().
 * Late-joining clients receive the init segment + all buffered media segments
 * immediately on connect so they can start playback from the beginning.
 */

import {
  VIDEO_PREBUFFER_SEGMENT_COUNT,
  VIDEO_SEGMENT_BUFFER_MAX_BYTES,
} from "@music-player/shared";

/** Maximum segments kept in the replay buffer for late joiners. */
const MAX_REPLAY_SEGMENTS = 30;

type StreamController = ReadableStreamDefaultController<Uint8Array>;

/** Wrap segment data with a 4-byte big-endian length prefix for reliable client-side reassembly. */
function frameSegment(data: Uint8Array): Uint8Array {
  const framed = new Uint8Array(4 + data.byteLength);
  const view = new DataView(framed.buffer);
  view.setUint32(0, data.byteLength);
  framed.set(data, 4);
  return framed;
}

const clients = new Set<StreamController>();
const clientByKey = new Map<string, StreamController>();
const clientKeyByController = new Map<StreamController, string>();

export interface VideoBuffer {
  initSegment: Uint8Array | null;
  segments: Uint8Array[];
  totalBytes: number;
  prebufferDone: boolean;
  segmentIndex: number;
}

export interface PushSegmentResult {
  prebufferReady: boolean;
}

let buffer: VideoBuffer = {
  initSegment: null,
  segments: [],
  totalBytes: 0,
  prebufferDone: false,
  segmentIndex: 0,
};

/** Enqueue data to all connected HTTP clients (length-prefixed). */
function broadcastToClients(data: Uint8Array): void {
  const framed = frameSegment(data);
  for (const controller of clients) {
    try {
      controller.enqueue(framed);
    } catch {
      clients.delete(controller);
      const key = clientKeyByController.get(controller);
      if (key) {
        if (clientByKey.get(key) === controller) clientByKey.delete(key);
        clientKeyByController.delete(controller);
      }
    }
  }
}

/** Register a new HTTP streaming client. Replays init + all buffered segments. */
export function addVideoClient(controller: StreamController, clientKey?: string): void {
  // Replay init segment so MSE SourceBuffer can initialize
  if (buffer.initSegment) {
    try {
      controller.enqueue(frameSegment(buffer.initSegment));
    } catch {
      return;
    }
  }

  // Replay all buffered media segments so late joiners can seek to current position
  for (const segment of buffer.segments) {
    try {
      controller.enqueue(frameSegment(segment));
    } catch {
      return;
    }
  }

  // Dedup: close old controller from same client key
  if (clientKey) {
    const previous = clientByKey.get(clientKey);
    if (previous && previous !== controller) {
      try {
        previous.close();
      } catch {
        /* already closed */
      }
      clients.delete(previous);
      clientKeyByController.delete(previous);
    }
    clientByKey.set(clientKey, controller);
    clientKeyByController.set(controller, clientKey);
  }

  clients.add(controller);
  console.log(
    `[video-clients] Client connected (${clients.size} total)${clientKey ? ` key=${clientKey}` : ""}`,
  );
}

/** Remove a disconnected HTTP streaming client. */
export function removeVideoClient(controller: StreamController): void {
  clients.delete(controller);
  const key = clientKeyByController.get(controller);
  if (key) {
    if (clientByKey.get(key) === controller) clientByKey.delete(key);
    clientKeyByController.delete(controller);
  }
  console.log(
    `[video-clients] Client disconnected (${clients.size} total)${key ? ` key=${key}` : ""}`,
  );
}

/** Store the fMP4 init segment and push to all connected clients. */
export function pushInitSegment(data: Uint8Array): void {
  buffer.initSegment = data;
  buffer.totalBytes += data.byteLength;
  broadcastToClients(data);
  console.log(`[video-clients] Init segment stored (${data.byteLength} bytes)`);
}

/** Store a media segment and push to all connected clients. */
export function pushMediaSegment(data: Uint8Array): PushSegmentResult {
  if (buffer.totalBytes + data.byteLength > VIDEO_SEGMENT_BUFFER_MAX_BYTES) {
    console.warn(
      `[video-clients] Buffer limit exceeded (${buffer.totalBytes} + ${data.byteLength} > ${VIDEO_SEGMENT_BUFFER_MAX_BYTES}), dropping segment`,
    );
    return { prebufferReady: false };
  }

  buffer.segments.push(data);
  buffer.totalBytes += data.byteLength;
  buffer.segmentIndex += 1;

  // Sliding window: drop old segments to cap memory and prevent late-joiner buffer overflow
  while (buffer.segments.length > MAX_REPLAY_SEGMENTS) {
    const dropped = buffer.segments.shift();
    if (dropped) {
      buffer.totalBytes -= dropped.byteLength;
    }
  }

  broadcastToClients(data);

  if (!buffer.prebufferDone && buffer.segments.length >= VIDEO_PREBUFFER_SEGMENT_COUNT) {
    buffer.prebufferDone = true;
    console.log(
      `[video-clients] Prebuffer ready (${buffer.segments.length} segments, ${buffer.totalBytes} bytes)`,
    );
    return { prebufferReady: true };
  }

  return { prebufferReady: false };
}

/** Return the current buffer state. */
export function getVideoBuffer(): Readonly<VideoBuffer> {
  return buffer;
}

/** Whether enough segments have been buffered for playback. */
export function isVideoPrebufferReady(): boolean {
  return buffer.prebufferDone;
}

/** Reset buffer for song change. Keeps client connections open. */
export function resetVideoBuffer(): void {
  buffer = {
    initSegment: null,
    segments: [],
    totalBytes: 0,
    prebufferDone: false,
    segmentIndex: 0,
  };
  console.log("[video-clients] Buffer reset");
}

/** Close all client connections and reset buffer. */
export function closeAllVideoClients(): void {
  for (const controller of clients) {
    try {
      controller.close();
    } catch {
      /* already closed */
    }
  }
  clients.clear();
  clientByKey.clear();
  clientKeyByController.clear();
  buffer = {
    initSegment: null,
    segments: [],
    totalBytes: 0,
    prebufferDone: false,
    segmentIndex: 0,
  };
  console.log("[video-clients] All clients closed, buffer reset");
}
