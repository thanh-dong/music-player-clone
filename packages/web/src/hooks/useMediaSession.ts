import { useEffect, useRef } from "react";

interface MediaSessionSong {
  title: string;
  addedByName: string;
  youtubeId: string;
  thumbnailUrl: string | null;
}

interface UseMediaSessionOptions {
  song: MediaSessionSong | null;
  isPlaying: boolean;
  isMuted: boolean;
  isAdmin: boolean;
  currentTime: number;
  durationSeconds: number;
  onMuteToggle: () => void;
  onNextSong: (() => void) | null;
  onSeek: ((seconds: number) => void) | null;
}

function buildArtwork(youtubeId: string, thumbnailUrl: string | null): MediaImage[] {
  const artwork: MediaImage[] = [];

  if (thumbnailUrl) {
    artwork.push({ src: thumbnailUrl, sizes: "320x180", type: "image/jpeg" });
  }

  // YouTube provides standard thumbnail sizes
  artwork.push(
    {
      src: `https://img.youtube.com/vi/${youtubeId}/default.jpg`,
      sizes: "120x90",
      type: "image/jpeg",
    },
    {
      src: `https://img.youtube.com/vi/${youtubeId}/mqdefault.jpg`,
      sizes: "320x180",
      type: "image/jpeg",
    },
    {
      src: `https://img.youtube.com/vi/${youtubeId}/hqdefault.jpg`,
      sizes: "480x360",
      type: "image/jpeg",
    },
  );

  return artwork;
}

export function useMediaSession({
  song,
  isPlaying,
  isMuted,
  isAdmin,
  currentTime,
  durationSeconds,
  onMuteToggle,
  onNextSong,
  onSeek,
}: UseMediaSessionOptions): void {
  const onMuteToggleRef = useRef(onMuteToggle);
  const onNextSongRef = useRef(onNextSong);
  const onSeekRef = useRef(onSeek);
  const durationRef = useRef(durationSeconds);
  // Read currentTime via ref so the position state effect doesn't re-run
  // on every 250ms tick — iOS auto-advances the progress bar.
  const currentTimeRef = useRef(currentTime);
  currentTimeRef.current = currentTime;

  // Keep callback refs fresh without re-running effects
  onMuteToggleRef.current = onMuteToggle;
  onNextSongRef.current = onNextSong;
  onSeekRef.current = onSeek;
  durationRef.current = durationSeconds;

  // No separate silent <audio> element needed. The bgAudioEl in useAudioPlayer
  // (MediaStreamDestination → <audio>) already keeps the iOS audio session alive
  // and activates Media Session. A second <audio> element looping a silent WAV
  // caused iOS audio pipeline interference — periodic micro-glitches at each
  // loop boundary that accumulated into an audible noise layer.

  // Update metadata when song changes
  useEffect(() => {
    if (!("mediaSession" in navigator)) return;

    if (!song) {
      navigator.mediaSession.metadata = null;
      return;
    }

    navigator.mediaSession.metadata = new MediaMetadata({
      title: song.title,
      artist: `@${song.addedByName}`,
      album: "SilentiumFM",
      artwork: buildArtwork(song.youtubeId, song.thumbnailUrl),
    });
  }, [song]);

  // Update playback state
  useEffect(() => {
    if (!("mediaSession" in navigator)) return;

    if (!song) {
      navigator.mediaSession.playbackState = "none";
    } else if (isPlaying && !isMuted) {
      navigator.mediaSession.playbackState = "playing";
    } else {
      navigator.mediaSession.playbackState = "paused";
    }
  }, [song, isPlaying, isMuted]);

  // Set position state for iOS lock screen progress bar.
  // Only triggered on meaningful state changes (song change, play/pause, mute).
  // currentTime is read via ref — NOT a dependency — so this doesn't re-run
  // every 250ms. iOS auto-advances the progress bar using playbackRate.
  // isPlaying and isMuted are intentional trigger deps — re-sync position on state change.
  // biome-ignore lint/correctness/useExhaustiveDependencies: intentional trigger deps
  useEffect(() => {
    if (!("mediaSession" in navigator) || !navigator.mediaSession.setPositionState) return;

    if (!song || durationSeconds <= 0) {
      try {
        navigator.mediaSession.setPositionState();
      } catch {
        // Some browsers throw when clearing position state
      }
      return;
    }

    try {
      navigator.mediaSession.setPositionState({
        duration: durationSeconds,
        playbackRate: 1,
        position: Math.min(Math.max(0, currentTimeRef.current), durationSeconds),
      });
    } catch {
      // Invalid state (e.g. position > duration during transition) — ignore
    }
  }, [song, isPlaying, isMuted, durationSeconds]);

  // Register action handlers
  // Re-register on song/playback changes for iOS first-load reliability.
  // On some iOS sessions, mediaSession may not be ready on initial mount.
  // biome-ignore lint/correctness/useExhaustiveDependencies: intentional trigger deps
  useEffect(() => {
    if (!("mediaSession" in navigator)) return;

    const handlePlay = (): void => {
      onMuteToggleRef.current();
    };

    const handlePause = (): void => {
      onMuteToggleRef.current();
    };

    navigator.mediaSession.setActionHandler("play", handlePlay);
    navigator.mediaSession.setActionHandler("pause", handlePause);

    navigator.mediaSession.setActionHandler("previoustrack", null);

    if (isAdmin) {
      navigator.mediaSession.setActionHandler("seekforward", (details) => {
        const offset = details.seekOffset ?? 10;
        const target = Math.min(currentTimeRef.current + offset, durationRef.current);
        onSeekRef.current?.(target);
      });
      navigator.mediaSession.setActionHandler("seekbackward", (details) => {
        const offset = details.seekOffset ?? 10;
        const target = Math.max(currentTimeRef.current - offset, 0);
        onSeekRef.current?.(target);
      });
      navigator.mediaSession.setActionHandler("seekto", (details) => {
        if (details.seekTime != null) {
          const target = Math.min(Math.max(details.seekTime, 0), durationRef.current);
          onSeekRef.current?.(target);
        }
      });
      const handleNext = (): void => {
        onNextSongRef.current?.();
      };
      navigator.mediaSession.setActionHandler(
        "nexttrack",
        onNextSongRef.current ? handleNext : null,
      );
    } else {
      // Non-admin: disable all controls. Without explicit null, iOS shows default ±10s skip buttons.
      navigator.mediaSession.setActionHandler("seekforward", null);
      navigator.mediaSession.setActionHandler("seekbackward", null);
      navigator.mediaSession.setActionHandler("seekto", null);
      navigator.mediaSession.setActionHandler("nexttrack", null);
    }

    return () => {
      navigator.mediaSession.setActionHandler("play", null);
      navigator.mediaSession.setActionHandler("pause", null);
      navigator.mediaSession.setActionHandler("seekforward", null);
      navigator.mediaSession.setActionHandler("seekbackward", null);
      navigator.mediaSession.setActionHandler("seekto", null);
      navigator.mediaSession.setActionHandler("previoustrack", null);
      navigator.mediaSession.setActionHandler("nexttrack", null);
    };
  }, [isAdmin, song, isPlaying, isMuted]);
}
