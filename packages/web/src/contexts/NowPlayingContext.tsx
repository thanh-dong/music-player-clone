import type { NowPlaying } from "@music-player/shared";
import { createContext, type ReactNode, useContext, useState } from "react";

interface NowPlayingContextValue {
  currentSong: NowPlaying | null;
  setCurrentSong: (song: NowPlaying | null) => void;
  isPlaying: boolean;
  setIsPlaying: (playing: boolean) => void;
  progress: number;
  setProgress: (progress: number) => void;
  volume: number;
  setVolume: (volume: number) => void;
  isMuted: boolean;
  setIsMuted: (muted: boolean) => void;
}

const NowPlayingContext = createContext<NowPlayingContextValue>({
  currentSong: null,
  setCurrentSong: () => {},
  isPlaying: false,
  setIsPlaying: () => {},
  progress: 0,
  setProgress: () => {},
  volume: 0.8,
  setVolume: () => {},
  isMuted: true,
  setIsMuted: () => {},
});

interface NowPlayingProviderProps {
  children: ReactNode;
}

export function NowPlayingProvider({ children }: NowPlayingProviderProps): ReactNode {
  const [currentSong, setCurrentSong] = useState<NowPlaying | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [volume, setVolume] = useState(0.8);
  const [isMuted, setIsMuted] = useState(true);

  return (
    <NowPlayingContext.Provider
      value={{
        currentSong,
        setCurrentSong,
        isPlaying,
        setIsPlaying,
        progress,
        setProgress,
        volume,
        setVolume,
        isMuted,
        setIsMuted,
      }}
    >
      {children}
    </NowPlayingContext.Provider>
  );
}

export function useNowPlaying(): NowPlayingContextValue {
  return useContext(NowPlayingContext);
}
