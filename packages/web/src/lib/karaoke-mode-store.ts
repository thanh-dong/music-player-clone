import type { VideoReadyPayload } from "@music-player/shared";
import { SocketEvent } from "@music-player/shared";
import { socket } from "./socket.js";

export interface KaraokeModeSnapshot {
  karaokeMode: boolean;
  videoReady: boolean;
  videoReadyPayload: VideoReadyPayload | null;
}

const defaultSnapshot: KaraokeModeSnapshot = {
  karaokeMode: false,
  videoReady: false,
  videoReadyPayload: null,
};

let snapshot: KaraokeModeSnapshot = defaultSnapshot;
let socketTookOver = false;
let listenersBound = false;

const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) {
    listener();
  }
}

function setSnapshot(next: KaraokeModeSnapshot): void {
  snapshot = next;
  emit();
}

function onKaraokeEnabled(): void {
  socketTookOver = true;
  setSnapshot({
    karaokeMode: true,
    videoReady: false,
    videoReadyPayload: null,
  });
  console.info("[karaoke] Karaoke mode enabled");
}

function onKaraokeDisabled(): void {
  socketTookOver = true;
  setSnapshot(defaultSnapshot);
  console.info("[karaoke] Karaoke mode disabled");
}

function onVideoReady(payload: VideoReadyPayload): void {
  socketTookOver = true;
  setSnapshot({
    karaokeMode: snapshot.karaokeMode,
    videoReady: true,
    videoReadyPayload: payload,
  });
}

function onNowPlayingChanged(): void {
  if (!snapshot.karaokeMode) return;

  setSnapshot({
    karaokeMode: true,
    videoReady: false,
    videoReadyPayload: null,
  });
}

export function ensureKaraokeModeStoreInitialized(): void {
  if (listenersBound) return;

  listenersBound = true;
  socket.on(SocketEvent.KARAOKE_ENABLED, onKaraokeEnabled);
  socket.on(SocketEvent.KARAOKE_DISABLED, onKaraokeDisabled);
  socket.on(SocketEvent.VIDEO_READY, onVideoReady);
  socket.on(SocketEvent.NOWPLAYING_CHANGED, onNowPlayingChanged);
}

export function seedKaraokeMode(initialKaraokeActive?: boolean, initialVideoReady?: boolean): void {
  if (socketTookOver || initialKaraokeActive === undefined) return;

  setSnapshot({
    karaokeMode: initialKaraokeActive,
    videoReady: initialKaraokeActive ? (initialVideoReady ?? snapshot.videoReady) : false,
    videoReadyPayload:
      initialKaraokeActive && (initialVideoReady ?? false) ? snapshot.videoReadyPayload : null,
  });
}

export function subscribeToKaraokeMode(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getKaraokeModeSnapshot(): KaraokeModeSnapshot {
  return snapshot;
}

export function resetKaraokeModeStoreForTests(): void {
  if (listenersBound) {
    socket.off(SocketEvent.KARAOKE_ENABLED, onKaraokeEnabled);
    socket.off(SocketEvent.KARAOKE_DISABLED, onKaraokeDisabled);
    socket.off(SocketEvent.VIDEO_READY, onVideoReady);
    socket.off(SocketEvent.NOWPLAYING_CHANGED, onNowPlayingChanged);
  }

  snapshot = defaultSnapshot;
  socketTookOver = false;
  listenersBound = false;
  listeners.clear();
}

ensureKaraokeModeStoreInitialized();
