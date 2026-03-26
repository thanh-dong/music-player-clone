import { useEffect, useSyncExternalStore } from "react";
import {
  ensureKaraokeModeStoreInitialized,
  getKaraokeModeSnapshot,
  type KaraokeModeSnapshot,
  seedKaraokeMode,
  subscribeToKaraokeMode,
} from "../lib/karaoke-mode-store.js";

export interface KaraokeModeState extends KaraokeModeSnapshot {}

/**
 * Listens for karaoke Socket.IO events and tracks mode state.
 * Pass `initialKaraokeActive` from the HTTP `nowPlaying.karaoke_active` field
 * so the correct state is shown before the socket connects.
 */
export function useKaraokeMode(
  initialKaraokeActive?: boolean,
  initialVideoReady?: boolean,
): KaraokeModeState {
  useEffect(() => {
    ensureKaraokeModeStoreInitialized();
  }, []);

  useEffect(() => {
    seedKaraokeMode(initialKaraokeActive, initialVideoReady);
  }, [initialKaraokeActive, initialVideoReady]);

  return useSyncExternalStore(
    subscribeToKaraokeMode,
    getKaraokeModeSnapshot,
    getKaraokeModeSnapshot,
  );
}
