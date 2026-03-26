import { createContext, useContext } from "react";

interface KaraokeOverlayContextValue {
  showOverlay: boolean;
  setShowOverlay: (v: boolean) => void;
  onEnableKaraoke: () => void;
  onDisableKaraoke: () => void;
  isAdmin: boolean;
}

export const KaraokeOverlayContext = createContext<KaraokeOverlayContextValue>({
  showOverlay: false,
  setShowOverlay: () => {},
  onEnableKaraoke: () => {},
  onDisableKaraoke: () => {},
  isAdmin: false,
});

export function useKaraokeOverlay(): KaraokeOverlayContextValue {
  return useContext(KaraokeOverlayContext);
}
