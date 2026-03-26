import type { NowPlaying, ReactionGroup } from "@music-player/shared";
import {
  BellOff,
  ChevronDown,
  EarOff,
  Headphones,
  Pause,
  PictureInPicture2,
  Play,
  SkipForward,
  SlidersHorizontal,
  Square,
  Video,
  VolumeX,
} from "lucide-react";
import type { ReactNode } from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAudioStream } from "../hooks/useAudioStream.js";
import { useListeners } from "../hooks/useListeners.js";
import { useMediaSession } from "../hooks/useMediaSession.js";
import { useVoiceBot } from "../hooks/useVoiceBot.js";
import { AUTO_START_AUDIO_EVENT } from "../lib/audio-autostart.js";
import { MUTE_UNTIL_NEXT_EVENT } from "../lib/mute-until-next-event.js";
import {
  persistStoredLastNonZeroVolume,
  persistStoredVolume,
  readStoredLastNonZeroVolume,
  readStoredVolume,
  sliderToGain,
  VOLUME_CHANGED_EVENT,
} from "../lib/volume.js";
import { EqualizerDoodle, VinylDoodle } from "./doodles/index.js";
import { KaraokePlayerBar } from "./KaraokePlayerBar.js";
import { LuckySkipButton } from "./LuckySkipButton.js";
import { QuickReactPopover } from "./QuickReactPopover.js";
import { ReactionBar } from "./ReactionBar.js";
import { SeekProgressBar } from "./SeekProgressBar.js";
import { ThumbnailDisk } from "./ThumbnailDisk.js";
import { VolumeControl } from "./VolumeControl.js";

interface NowPlayingBarProps {
  song: NowPlaying | null;
  isLoading?: boolean;
  isAdmin: boolean;
  /** Whether the current user has flagged the now-playing song (from playlist data). */
  userFlaggedNowPlaying?: boolean;
  /** Whether the current user has muted the now-playing song (from playlist data). */
  userMutedNowPlaying?: boolean;
  onMuteSong?: (songId: number) => void;
  onUnmuteSong?: (youtubeId: string) => void;
  onSeekBroadcast: (seconds: number) => void;
  isSeekPending: boolean;
  showAdminControls?: boolean;
  onToggleAdminControls?: () => void;
  onNextSong?: () => void;
  onPauseBroadcast?: () => void;
  onResumeBroadcast?: () => void;
  onStopBroadcast?: () => void;
  isBroadcastControlPending?: boolean;
  isSongSwitchPending?: boolean;
  /** Karaoke mode state for NowPlayingBar rendering */
  karaokeMode?: boolean;
  videoReady?: boolean;
  showKaraokeOverlay?: boolean;
  onToggleKaraokeOverlay?: () => void;
  onEnterKaraokePictureInPicture?: () => void;
  karaokeVolume?: number;
  karaokeMuted?: boolean;
  onKaraokeVolumeChange?: (volume: number) => void;
  onKaraokeMuteToggle?: () => void;
  user: {
    slack_id: string;
    display_name: string;
    avatar_url: string | null;
    is_demo: boolean;
  } | null;
  skipUsed: boolean;
  skipFeatureEnabled: boolean;
  onSkip: (songId: number) => void;
  isSkipPending: boolean;
  reactions: ReactionGroup[];
  currentUserId: string | null;
  onToggleReaction: (songId: number, emoji: string) => void;
  isReactionPending?: boolean;
}

const DEFAULT_VOLUME = 0.8;

function formatTimeRemaining(seconds: number): string {
  if (seconds <= 0) return "0 sec";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  if (mins > 0 && secs > 0) return `${mins} min ${secs} sec`;
  if (mins > 0) return `${mins} min`;
  return `${secs} sec`;
}

export function NowPlayingBar({
  song,
  isLoading = false,
  isAdmin,
  userFlaggedNowPlaying = false,
  userMutedNowPlaying = false,
  onMuteSong,
  onUnmuteSong,
  onSeekBroadcast,
  isSeekPending,
  showAdminControls,
  onToggleAdminControls,
  onNextSong,
  onPauseBroadcast,
  onResumeBroadcast,
  onStopBroadcast,
  isBroadcastControlPending = false,
  isSongSwitchPending = false,
  user,
  skipUsed,
  skipFeatureEnabled,
  onSkip,
  isSkipPending,
  karaokeMode = false,
  videoReady = false,
  showKaraokeOverlay = false,
  onToggleKaraokeOverlay,
  onEnterKaraokePictureInPicture,
  karaokeVolume = DEFAULT_VOLUME,
  karaokeMuted = false,
  onKaraokeVolumeChange,
  onKaraokeMuteToggle,
  reactions,
  currentUserId,
  onToggleReaction,
  isReactionPending = false,
}: NowPlayingBarProps): ReactNode {
  const { streamState, currentTime, setVolume, startListening, stopListening } =
    useAudioStream(song);

  // Kill switch: stop audio when karaoke overlay is visible, restart when hidden
  const karaokeVisibleRef = useRef(false);
  useEffect(() => {
    const wasVisible = karaokeVisibleRef.current;
    const isVisible = karaokeMode && showKaraokeOverlay;
    karaokeVisibleRef.current = isVisible;

    if (isVisible && !wasVisible) {
      // Opening karaoke overlay → kill audio stream
      stopListening();
    } else if (!isVisible && wasVisible) {
      // Closing karaoke overlay or karaoke disabled → restart audio
      startListening();
      const storedVolume = readStoredVolume() ?? DEFAULT_VOLUME;
      setVolumeState(storedVolume);
      setVolume(sliderToGain(storedVolume));
      setIsMuted(storedVolume === 0);
    }
  }, [karaokeMode, showKaraokeOverlay, stopListening, startListening, setVolume]);

  const [volume, setVolumeState] = useState(() => readStoredVolume() ?? DEFAULT_VOLUME);

  // Voice bot: ref prevents volume-sync useEffect from overriding crossfade
  const announcementActiveRef = useRef(false);
  // Pass gain (not slider position) so voice bot can scale it correctly during crossfade
  useVoiceBot({
    setMusicVolume: setVolume,
    musicVolume: sliderToGain(volume),
    announcementActiveRef,
  });
  const [isMuted, setIsMuted] = useState(() => {
    const initialVolume = readStoredVolume();
    return initialVolume === 0;
  });
  const [lastNonZeroVolume, setLastNonZeroVolume] = useState(() => {
    // Prefer the dedicated nonzero-volume key so reloading after muting restores correctly.
    // Falls back to current stored volume if > 0, then DEFAULT_VOLUME.
    const nonZeroStored = readStoredLastNonZeroVolume();
    if (nonZeroStored !== null && nonZeroStored > 0) return nonZeroStored;
    const currentStored = readStoredVolume();
    if (currentStored !== null && currentStored > 0) return currentStored;
    return DEFAULT_VOLUME;
  });
  const [muteUntilNext, setMuteUntilNext] = useState(false);
  const prevYoutubeIdRef = useRef(song?.youtube_id ?? null);
  const flagTriggeredMuteRef = useRef(false);
  const wasMutedBeforeFlagRef = useRef(false);
  const preFlagMutedSnapshotRef = useRef<boolean | null>(null);

  const durationSeconds = song?.duration_seconds ?? 0;
  const progress = durationSeconds > 0 ? Math.min(currentTime / durationSeconds, 1) : 0;
  const isPlaying = streamState === "playing";
  const isBuffering = streamState === "buffering";
  const isIdle = streamState === "idle";
  const isPreparing = song?.stream_state === "processing";

  const userSlackId = user?.slack_id ?? null;
  const userDisplayName = user?.display_name ?? null;
  const userAvatarUrl = user?.avatar_url ?? null;
  const listenerUser = useMemo(
    () =>
      userSlackId && userDisplayName
        ? {
            slack_id: userSlackId,
            display_name: userDisplayName,
            avatar_url: userAvatarUrl,
          }
        : null,
    [userSlackId, userDisplayName, userAvatarUrl],
  );

  useListeners({
    streamState,
    user: listenerUser,
    isDemo: user?.is_demo ?? false,
    nowPlaying: song !== null,
    karaokeActive: karaokeMode && showKaraokeOverlay,
  });

  useEffect(() => {
    function onAutoStartAudio(): void {
      if (streamState === "idle") {
        startListening();
      }
    }

    window.addEventListener(AUTO_START_AUDIO_EVENT, onAutoStartAudio);
    return () => {
      window.removeEventListener(AUTO_START_AUDIO_EVENT, onAutoStartAudio);
    };
  }, [startListening, streamState]);

  // Auto-unmute when song changes + reset flag-mute state
  const flagMutedRef = useRef(false);
  const dbMutedRef = useRef(false);
  useEffect(() => {
    const currentId = song?.youtube_id ?? null;
    if (prevYoutubeIdRef.current !== currentId && currentId !== null) {
      flagMutedRef.current = false;
      dbMutedRef.current = false;
      flagTriggeredMuteRef.current = false;
      wasMutedBeforeFlagRef.current = false;
      preFlagMutedSnapshotRef.current = null;
      if (muteUntilNext) {
        setMuteUntilNext(false);
        setIsMuted(false);
        const restored = Math.max(lastNonZeroVolume, 0.05);
        setVolumeState(restored);
        setVolume(sliderToGain(restored));
      }
    }
    prevYoutubeIdRef.current = currentId;
  }, [song?.youtube_id, muteUntilNext, lastNonZeroVolume, setVolume]);

  // Auto-mute when user has flagged the now-playing song
  useEffect(() => {
    if (userFlaggedNowPlaying && !flagMutedRef.current) {
      flagMutedRef.current = true;
      if (flagTriggeredMuteRef.current && preFlagMutedSnapshotRef.current !== null) {
        wasMutedBeforeFlagRef.current = preFlagMutedSnapshotRef.current;
      } else {
        wasMutedBeforeFlagRef.current = isMuted || volume === 0;
      }
      preFlagMutedSnapshotRef.current = null;
      setVolume(0);
      setVolumeState(0);
      setIsMuted(true);
    } else if (!userFlaggedNowPlaying && flagMutedRef.current) {
      flagMutedRef.current = false;
      if (flagTriggeredMuteRef.current && muteUntilNext && !dbMutedRef.current) {
        setMuteUntilNext(false);
      }
      flagTriggeredMuteRef.current = false;
      if (dbMutedRef.current || wasMutedBeforeFlagRef.current) {
        setVolumeState(0);
        setVolume(0);
        setIsMuted(true);
      } else {
        const restored = Math.max(lastNonZeroVolume, 0.05);
        setVolumeState(restored);
        setVolume(sliderToGain(restored));
        setIsMuted(false);
      }
      wasMutedBeforeFlagRef.current = false;
      preFlagMutedSnapshotRef.current = null;
    }
  }, [userFlaggedNowPlaying, isMuted, volume, lastNonZeroVolume, muteUntilNext, setVolume]);

  const activateMuteUntilNext = useCallback(() => {
    setMuteUntilNext(true);
    setVolumeState(0);
    setVolume(0);
    setIsMuted(true);
  }, [setVolume]);

  const remainingSeconds = durationSeconds > 0 ? Math.max(0, durationSeconds - currentTime) : 0;

  // Listen for mute-until-next event from FlagModal
  useEffect(() => {
    const handler = (): void => {
      preFlagMutedSnapshotRef.current =
        dbMutedRef.current || muteUntilNext || isMuted || volume === 0;
      flagTriggeredMuteRef.current = true;
      activateMuteUntilNext();
    };
    window.addEventListener(MUTE_UNTIL_NEXT_EVENT, handler);
    return () => window.removeEventListener(MUTE_UNTIL_NEXT_EVENT, handler);
  }, [activateMuteUntilNext, isMuted, muteUntilNext, volume]);

  // Auto-mute when user has muted the now-playing song (DB-backed)
  useEffect(() => {
    if (userMutedNowPlaying && !dbMutedRef.current && !flagMutedRef.current) {
      dbMutedRef.current = true;
      activateMuteUntilNext();
    } else if (!userMutedNowPlaying && dbMutedRef.current) {
      dbMutedRef.current = false;
      if (muteUntilNext && !flagMutedRef.current) {
        setMuteUntilNext(false);
        const restored = Math.max(lastNonZeroVolume, 0.05);
        setVolumeState(restored);
        setVolume(sliderToGain(restored));
        setIsMuted(false);
      }
    }
  }, [userMutedNowPlaying, lastNonZeroVolume, setVolume, activateMuteUntilNext, muteUntilNext]);

  useEffect(() => {
    // Don't override volume while voice bot announcement is playing (crossfade active)
    if (announcementActiveRef.current) return;
    if (karaokeMode) return;
    setVolume(sliderToGain(volume));
  }, [karaokeMode, setVolume, volume]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    persistStoredVolume(volume);
  }, [volume]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    persistStoredLastNonZeroVolume(lastNonZeroVolume);
  }, [lastNonZeroVolume]);

  useEffect(() => {
    function syncVolumeFromStorage(): void {
      const storedVolume = readStoredVolume();
      if (storedVolume === null) return;

      setVolumeState(storedVolume);
      setIsMuted(storedVolume === 0);

      const storedLastNonZero = readStoredLastNonZeroVolume();
      if (storedLastNonZero !== null && storedLastNonZero > 0) {
        setLastNonZeroVolume(storedLastNonZero);
      }
    }

    window.addEventListener(VOLUME_CHANGED_EVENT, syncVolumeFromStorage);
    return () => {
      window.removeEventListener(VOLUME_CHANGED_EVENT, syncVolumeFromStorage);
    };
  }, []);

  const handleCenterControl = useCallback(() => {
    if (!song) return;
    if (userFlaggedNowPlaying) return;

    if (isIdle) {
      setVolume(sliderToGain(volume));
      startListening();
      return;
    }

    if (isMuted || volume === 0) {
      const restoredVolume = Math.max(lastNonZeroVolume, 0.05);
      setVolumeState(restoredVolume);
      setVolume(sliderToGain(restoredVolume));
      setIsMuted(false);
      if (muteUntilNext) {
        setMuteUntilNext(false);
        flagTriggeredMuteRef.current = false;
        if (song.youtube_id && userMutedNowPlaying) {
          onUnmuteSong?.(song.youtube_id);
        }
      }
    } else {
      setVolumeState(0);
      setVolume(0);
      setIsMuted(true);
    }
  }, [
    song,
    isIdle,
    startListening,
    isMuted,
    setVolume,
    volume,
    lastNonZeroVolume,
    muteUntilNext,
    userMutedNowPlaying,
    userFlaggedNowPlaying,
    onUnmuteSong,
  ]);

  const handleVolumeChange = useCallback(
    (newVolume: number) => {
      setVolumeState(newVolume);
      setVolume(sliderToGain(newVolume));
      if (newVolume > 0) {
        setLastNonZeroVolume(newVolume);
        setIsMuted(false);
        if (muteUntilNext) {
          setMuteUntilNext(false);
          flagTriggeredMuteRef.current = false;
          if (song?.youtube_id && userMutedNowPlaying) {
            onUnmuteSong?.(song.youtube_id);
          }
        }
      } else {
        setIsMuted(true);
      }
    },
    [setVolume, muteUntilNext, song?.youtube_id, userMutedNowPlaying, onUnmuteSong],
  );

  const handleMuteToggle = useCallback(() => {
    if (isMuted || volume === 0) {
      const restoredVolume = Math.max(lastNonZeroVolume, 0.05);
      setVolumeState(restoredVolume);
      setVolume(sliderToGain(restoredVolume));
      setIsMuted(false);
      if (muteUntilNext) {
        setMuteUntilNext(false);
        flagTriggeredMuteRef.current = false;
        if (song?.youtube_id && userMutedNowPlaying) {
          onUnmuteSong?.(song.youtube_id);
        }
      }
    } else {
      setVolumeState(0);
      setVolume(0);
      setIsMuted(true);
    }
  }, [
    isMuted,
    volume,
    setVolume,
    lastNonZeroVolume,
    muteUntilNext,
    song?.youtube_id,
    userMutedNowPlaying,
    onUnmuteSong,
  ]);

  const clearMuteUntilNext = useCallback(() => {
    if (userFlaggedNowPlaying || !muteUntilNext) return;

    setMuteUntilNext(false);
    flagTriggeredMuteRef.current = false;
    const restored = Math.max(lastNonZeroVolume, 0.05);
    setVolumeState(restored);
    setVolume(sliderToGain(restored));
    setIsMuted(false);

    if (song?.youtube_id && userMutedNowPlaying) {
      onUnmuteSong?.(song.youtube_id);
    }
  }, [
    userFlaggedNowPlaying,
    muteUntilNext,
    lastNonZeroVolume,
    setVolume,
    song?.youtube_id,
    userMutedNowPlaying,
    onUnmuteSong,
  ]);

  const toggleMuteUntilNext = useCallback(() => {
    if (muteUntilNext) {
      setMuteUntilNext(false);
      flagTriggeredMuteRef.current = false;
      const restored = Math.max(lastNonZeroVolume, 0.05);
      setVolumeState(restored);
      setVolume(sliderToGain(restored));
      setIsMuted(false);
      if (song?.youtube_id && userMutedNowPlaying) {
        onUnmuteSong?.(song.youtube_id);
      }
    } else {
      flagTriggeredMuteRef.current = false;
      activateMuteUntilNext();
      if (song?.id) {
        onMuteSong?.(song.id);
      }
    }
  }, [
    muteUntilNext,
    lastNonZeroVolume,
    setVolume,
    activateMuteUntilNext,
    song?.id,
    song?.youtube_id,
    userMutedNowPlaying,
    onMuteSong,
    onUnmuteSong,
  ]);

  const mediaSong = useMemo(
    () =>
      song
        ? {
            title: song.title,
            addedByName: song.added_by_name,
            youtubeId: song.youtube_id,
            thumbnailUrl: song.thumbnail_url,
          }
        : null,
    [song],
  );

  useMediaSession({
    song: mediaSong,
    isPlaying,
    isMuted,
    isAdmin,
    currentTime,
    durationSeconds,
    onMuteToggle: handleMuteToggle,
    onNextSong: onNextSong ?? null,
    onSeek: isAdmin ? onSeekBroadcast : null,
  });

  const [isFullscreenOpen, setIsFullscreenOpen] = useState(false);

  const thumbnail =
    song?.thumbnail_url ??
    (song ? `https://img.youtube.com/vi/${song.youtube_id}/mqdefault.jpg` : null);
  const fullscreenBackground =
    song?.thumbnail_url ??
    (song ? `https://img.youtube.com/vi/${song.youtube_id}/hqdefault.jpg` : null);

  const listenIcon = isBuffering ? (
    <VinylDoodle className="h-4 w-4 text-page-bg" />
  ) : isIdle ? (
    <EarOff size={16} className="text-page-bg" />
  ) : isMuted || volume === 0 ? (
    <EarOff size={16} className="text-page-bg" />
  ) : (
    <Headphones size={16} className="text-page-bg" />
  );

  const listenLabel = isIdle
    ? "Listen to broadcast"
    : isMuted
      ? "Resume broadcast audio"
      : "Mute broadcast audio";

  return (
    <>
      {/* ── Desktop bar (sm+) ─────────────────────────────────────────── */}
      {song && (userFlaggedNowPlaying || muteUntilNext) ? (
        /* Mute takeover bar */
        <div
          data-demo-target="now-playing-bar"
          className={`fixed bottom-0 left-0 right-0 z-50 hidden h-(--spacing-bar-height) flex-col justify-center border-t bg-surface/95 px-5 backdrop-blur-sm sm:flex ${
            userFlaggedNowPlaying ? "border-red-accent/30" : "border-amber-accent/40"
          }`}
        >
          <div className="flex items-center gap-3">
            <VolumeX
              size={18}
              className={`shrink-0 ${userFlaggedNowPlaying ? "text-red-accent" : "text-yellow-accent"}`}
            />
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-sm-plus font-semibold text-text-primary">
                {userFlaggedNowPlaying
                  ? "This song is muted because you flagged it"
                  : "This song is muted until next song"}
              </span>
              <span className="text-xs-plus text-text-muted">
                Ends in {formatTimeRemaining(remainingSeconds)}
              </span>
            </div>
            {isAdmin && onToggleAdminControls && (
              <button
                type="button"
                onClick={onToggleAdminControls}
                className={`flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors ${
                  showAdminControls
                    ? "bg-accent-soft text-accent-primary"
                    : "text-text-muted hover:text-text-primary"
                }`}
                aria-label={showAdminControls ? "Hide admin controls" : "Show admin controls"}
              >
                <SlidersHorizontal size={14} />
              </button>
            )}
          </div>
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-surface-elevated">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                userFlaggedNowPlaying ? "bg-red-accent/60" : "bg-amber-accent/70"
              }`}
              style={{ width: `${progress * 100}%` }}
            />
          </div>
        </div>
      ) : (
        /* Normal desktop bar */
        <div
          data-demo-target="now-playing-bar"
          className="fixed bottom-0 left-0 right-0 z-50 hidden h-(--spacing-bar-height) items-center border-t border-border bg-surface/95 px-5 shadow-xs backdrop-blur-sm sm:flex"
        >
          {/* Left: song info */}
          <div
            data-demo-target="now-playing-info"
            className="group/npinfo relative flex w-(--spacing-song-info-width) items-center gap-3.5 overflow-hidden"
          >
            {song && thumbnail ? (
              <>
                {currentUserId && !karaokeMode && (
                  <div className="pointer-events-none opacity-0 group-hover/npinfo:pointer-events-auto group-hover/npinfo:opacity-100">
                    <QuickReactPopover
                      songId={song.id}
                      onToggleReaction={onToggleReaction}
                      isPending={isReactionPending}
                    />
                  </div>
                )}
                {karaokeMode ? (
                  <div className="flex h-12 w-12 shrink-0 overflow-hidden rounded-md opacity-90">
                    <img src={thumbnail} alt={song.title} className="h-full w-full object-cover" />
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setIsFullscreenOpen(true)}
                    className="focus-ring flex h-12 w-12 shrink-0 cursor-pointer overflow-hidden rounded-md"
                    aria-label="Open now playing fullscreen"
                  >
                    <img src={thumbnail} alt={song.title} className="h-full w-full object-cover" />
                  </button>
                )}
                <div className="flex min-w-0 flex-col gap-0.5">
                  <div className="flex items-center gap-1.5 overflow-hidden">
                    <span className="truncate text-sm-plus font-semibold text-text-primary">
                      {song.title}
                    </span>
                    <span className="shrink-0 rounded-full bg-surface-elevated px-1.5 py-0.5 font-mono text-xs font-semibold text-text-primary">
                      {song.vote_count}
                    </span>
                  </div>
                  <span className="truncate text-xs-plus text-text-muted">
                    by @{song.added_by_name}
                  </span>
                  <div className="max-w-full overflow-x-auto scrollbar-none">
                    <ReactionBar
                      songId={song.id}
                      reactions={reactions}
                      currentUserId={currentUserId}
                      onToggleReaction={onToggleReaction}
                      isPending={isReactionPending}
                      size="compact"
                      wrap={false}
                    />
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-md bg-gradient-to-br from-surface-elevated to-surface-hover ring-1 ring-border">
                  {isLoading ? (
                    <VinylDoodle className="h-8 w-8 text-text-muted" />
                  ) : (
                    <EqualizerDoodle className="h-10 w-10 text-accent-secondary/50" />
                  )}
                </div>
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="truncate text-sm-plus font-semibold text-text-primary">
                    {isLoading ? "Loading current broadcast..." : "Nothing playing right now"}
                  </span>
                  <span className="truncate text-xs-plus text-text-muted">
                    {isLoading
                      ? "Checking runtime stream status"
                      : "Pick a track to start the broadcast"}
                  </span>
                </div>
              </>
            )}
          </div>

          {/* Center: controls + progress — absolutely centered on full viewport */}
          <div className="absolute left-1/2 -translate-x-1/2 flex flex-col items-center gap-1.5">
            {karaokeMode && song ? (
              <KaraokePlayerBar
                song={song}
                showOverlay={showKaraokeOverlay}
                onToggleOverlay={onToggleKaraokeOverlay ?? (() => {})}
              />
            ) : (
              <>
                <div className="flex items-center gap-5">
                  <button
                    type="button"
                    onClick={handleCenterControl}
                    disabled={!song}
                    className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-accent-primary transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-30"
                    data-demo-target="now-playing-play-button"
                    aria-label={listenLabel}
                  >
                    {listenIcon}
                  </button>
                </div>
                <div data-demo-target="now-playing-progress" className="flex items-center gap-2">
                  <SeekProgressBar
                    trackKey={song?.youtube_id ?? null}
                    progress={progress}
                    currentTime={currentTime}
                    duration={durationSeconds}
                    isAdmin={isAdmin}
                    onSeek={onSeekBroadcast}
                    isLoading={isSeekPending}
                    isDisabled={isPreparing}
                  />
                </div>
              </>
            )}
          </div>

          {/* Right: mode switcher (karaoke) OR live badge + volume (audio) */}
          <div className="ml-auto flex min-w-(--spacing-song-info-width) items-center justify-end gap-4">
            {karaokeMode ? (
              /* Karaoke mode: admin controls + shared video volume when overlay is hidden */
              <>
                {isAdmin && onToggleAdminControls && (
                  <button
                    type="button"
                    onClick={onToggleAdminControls}
                    className={`flex h-7 w-7 cursor-pointer items-center justify-center rounded-full transition-colors ${
                      showAdminControls
                        ? "bg-accent-soft text-accent-primary"
                        : "text-text-muted hover:text-text-primary"
                    }`}
                    aria-label={showAdminControls ? "Hide admin controls" : "Show admin controls"}
                  >
                    <SlidersHorizontal size={14} />
                  </button>
                )}
                {!showKaraokeOverlay && song && onKaraokeVolumeChange && onKaraokeMuteToggle && (
                  <VolumeControl
                    volume={karaokeVolume}
                    isMuted={karaokeMuted}
                    onVolumeChange={onKaraokeVolumeChange}
                    onMuteToggle={onKaraokeMuteToggle}
                    disabled={false}
                  />
                )}
              </>
            ) : (
              /* Normal audio mode: live badge + volume */
              <>
                {song && isPreparing && !isPlaying && (
                  <div className="shrink-0 rounded-full border border-amber-accent/40 bg-accent-soft px-2.5 py-1 text-xs-tight font-semibold tracking-[0.8px] text-amber-accent">
                    PREPARING
                  </div>
                )}
                {song && isPlaying && !muteUntilNext && (
                  <div className="flex shrink-0 items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-accent-primary" />
                    <span className="text-xs-tight font-bold tracking-[1px] text-accent-primary">
                      LIVE
                    </span>
                  </div>
                )}
                {muteUntilNext && song && (
                  <div className="shrink-0 rounded-full border border-amber-accent/40 bg-accent-soft px-2.5 py-1 text-xs-tight font-semibold tracking-[0.8px] text-amber-accent">
                    MUTED TIL NEXT
                  </div>
                )}
                {!song && (
                  <div className="shrink-0 rounded-full border border-border bg-surface-elevated px-2.5 py-1 text-xs-tight font-semibold tracking-[0.8px] text-text-muted">
                    {isLoading ? "LOADING" : "STANDBY"}
                  </div>
                )}
                {song && skipFeatureEnabled && (
                  <LuckySkipButton
                    songId={song.id}
                    skipUsed={skipUsed}
                    onSkip={onSkip}
                    isPending={isSkipPending}
                  />
                )}
                {isAdmin && onToggleAdminControls && (
                  <button
                    type="button"
                    onClick={onToggleAdminControls}
                    className={`flex h-7 w-7 cursor-pointer items-center justify-center rounded-full transition-colors ${
                      showAdminControls
                        ? "bg-accent-soft text-accent-primary"
                        : "text-text-muted hover:text-text-primary"
                    }`}
                    aria-label={showAdminControls ? "Hide admin controls" : "Show admin controls"}
                  >
                    <SlidersHorizontal size={14} />
                  </button>
                )}
                <VolumeControl
                  volume={volume}
                  isMuted={isMuted}
                  onVolumeChange={handleVolumeChange}
                  onMuteToggle={handleMuteToggle}
                  disabled={!song}
                />
              </>
            )}
          </div>
        </div>
      )}

      {/* ── Mobile mini-bar (< sm) ───────────────────────────────────── */}
      <div className="fixed bottom-0 left-0 right-0 z-50 sm:hidden">
        {/* Progress bar at top of bar */}
        <div className="h-1 w-full bg-surface-elevated">
          <div
            className={`h-full transition-all duration-150 ${
              userFlaggedNowPlaying
                ? "bg-red-accent/60"
                : muteUntilNext
                  ? "bg-yellow-accent/70"
                  : "bg-green-accent"
            }`}
            style={{ width: `${progress * 100}%` }}
          />
        </div>
        {/* biome-ignore lint/a11y/useKeyWithClickEvents: mobile-only tap target */}
        {/* biome-ignore lint/a11y/noStaticElementInteractions: mobile-only tap target */}
        <div
          className={`flex h-14 items-center gap-3 border-t bg-surface/95 px-4 backdrop-blur-sm ${
            userFlaggedNowPlaying
              ? "border-red-accent/30"
              : muteUntilNext
                ? "border-yellow-accent/40"
                : "border-border"
          }`}
          onClick={() => {
            if (!karaokeMode) {
              setIsFullscreenOpen(true);
            }
          }}
        >
          {song && thumbnail ? (
            <img
              src={thumbnail}
              alt={song.title}
              className="h-10 w-10 shrink-0 rounded-md object-cover"
            />
          ) : (
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-surface-elevated">
              {isLoading ? (
                <VinylDoodle className="h-5 w-5 text-text-muted" />
              ) : (
                <EqualizerDoodle className="h-5 w-5 text-text-muted/70" />
              )}
            </div>
          )}
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <div className="flex items-center gap-2">
              <span className="truncate text-sm font-semibold text-text-primary">
                {song?.title ?? (isLoading ? "Loading..." : "Nothing playing")}
              </span>
              {/* Jamming equalizer bars when playing (hidden in karaoke mode) */}
              {song && isPlaying && !muteUntilNext && !userFlaggedNowPlaying && !karaokeMode && (
                <span
                  role="img"
                  className="flex h-3 shrink-0 items-end gap-[2px]"
                  aria-label="Playing"
                >
                  <span className="w-[3px] animate-[mini-bar1_0.8s_ease-in-out_infinite] rounded-full bg-accent-primary" />
                  <span className="w-[3px] animate-[mini-bar2_0.6s_ease-in-out_infinite_0.2s] rounded-full bg-accent-primary" />
                  <span className="w-[3px] animate-[mini-bar3_0.7s_ease-in-out_infinite_0.1s] rounded-full bg-accent-primary" />
                </span>
              )}
              {/* Mute status indicators */}
              {song && userFlaggedNowPlaying && (
                <VolumeX size={12} className="shrink-0 text-red-accent" />
              )}
              {song && muteUntilNext && !userFlaggedNowPlaying && (
                <BellOff size={12} className="shrink-0 text-yellow-accent" />
              )}
            </div>
            {song && (
              <span className="truncate text-xs text-text-muted">@{song.added_by_name}</span>
            )}
          </div>
          {/* biome-ignore lint/a11y/useKeyWithClickEvents: stopPropagation wrapper */}
          {/* biome-ignore lint/a11y/noStaticElementInteractions: stopPropagation wrapper */}
          <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
            {karaokeMode ? (
              <>
                <button
                  type="button"
                  onClick={onToggleKaraokeOverlay}
                  disabled={!song || !onToggleKaraokeOverlay}
                  className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-purple-500 text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-30"
                  aria-label={showKaraokeOverlay ? "Hide video" : "Show video"}
                >
                  <Video size={18} />
                </button>
                <button
                  type="button"
                  onClick={onEnterKaraokePictureInPicture}
                  disabled={!song || !videoReady || !onEnterKaraokePictureInPicture}
                  className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border border-border bg-surface-elevated text-text-primary transition-colors hover:bg-surface-hover disabled:cursor-not-allowed disabled:opacity-30"
                  aria-label="Open picture in picture"
                >
                  <PictureInPicture2 size={18} />
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={handleCenterControl}
                disabled={!song || userFlaggedNowPlaying}
                className={`flex h-9 w-9 cursor-pointer items-center justify-center rounded-full transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-30 ${
                  userFlaggedNowPlaying
                    ? "bg-red-accent/80"
                    : muteUntilNext
                      ? "bg-amber-accent/80"
                      : "bg-accent-primary"
                }`}
                aria-label={listenLabel}
              >
                {listenIcon}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* ── Fullscreen player overlay ────────────────────────────────── */}
      <div
        className={`fixed inset-0 z-[60] flex flex-col overflow-hidden bg-page-bg transition-transform duration-300 ease-out ${
          isFullscreenOpen ? "translate-y-0" : "translate-y-full"
        }`}
        aria-hidden={!isFullscreenOpen}
      >
        {isFullscreenOpen && fullscreenBackground && (
          <>
            <div
              className="absolute inset-0 scale-105 bg-cover bg-center opacity-80 blur-xl"
              style={{ backgroundImage: `url(${fullscreenBackground})` }}
            />
            <div className="absolute inset-0 bg-page-bg/45" />
          </>
        )}

        {/* Header */}
        <div className="relative z-10 flex items-center justify-between px-4 py-3">
          <span className="text-xs font-bold uppercase tracking-widest text-text-muted">
            Now Playing
          </span>
          <button
            type="button"
            onClick={() => setIsFullscreenOpen(false)}
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-text-secondary transition-colors hover:text-text-primary"
            aria-label="Minimize player"
          >
            <ChevronDown size={20} />
          </button>
        </div>

        {/* Content */}
        <div className="relative z-10 flex flex-1 items-center justify-center px-4 pb-8 sm:px-8 sm:pb-10">
          <div className="relative flex w-full max-w-lg flex-col items-center gap-6 rounded-2xl border border-border/85 bg-surface/92 px-5 py-6 shadow-2xl sm:px-8 sm:py-8">
            {/* Large artwork disk */}
            <ThumbnailDisk
              thumbnailUrl={thumbnail}
              title={song?.title ?? "Now playing"}
              spin={isPlaying}
              size="lg"
            />

            {/* Song info + vote inline */}
            <div className="flex w-full max-w-72 flex-col items-center gap-1.5">
              <span className="max-w-full break-words text-center text-lg font-bold text-text-primary">
                {song?.title ?? (isLoading ? "Loading..." : "Nothing playing")}
              </span>
              {song && (
                <div className="flex items-center gap-2">
                  <span className="text-sm text-text-muted">by @{song.added_by_name}</span>
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-surface-elevated font-mono text-xs font-semibold text-text-primary">
                    {song.vote_count}
                  </span>
                </div>
              )}
              {song && isPreparing && !isPlaying && (
                <span className="rounded-full border border-yellow-accent/40 bg-yellow-accent/10 px-2.5 py-0.5 text-xs font-semibold text-yellow-accent">
                  PREPARING
                </span>
              )}
              {song && isPlaying && (
                <div className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-green-accent" />
                  <span className="text-xs font-bold tracking-[1px] text-green-accent">LIVE</span>
                </div>
              )}
              {song && (
                <FullscreenReactionArea
                  song={song}
                  reactions={reactions}
                  currentUserId={currentUserId}
                  onToggleReaction={onToggleReaction}
                  isReactionPending={isReactionPending}
                />
              )}
            </div>

            {/* Progress bar */}
            <div className="w-full max-w-72">
              <SeekProgressBar
                trackKey={song?.youtube_id ?? null}
                progress={progress}
                currentTime={currentTime}
                duration={durationSeconds}
                isAdmin={isAdmin}
                onSeek={onSeekBroadcast}
                isLoading={isSeekPending}
                isDisabled={isPreparing}
                fullWidth
              />
            </div>

            {song && (userFlaggedNowPlaying || muteUntilNext) ? (
              userFlaggedNowPlaying ? (
                <div className="flex w-full max-w-72 items-center gap-3 rounded-xl border border-red-accent/30 bg-red-accent/10 px-4 py-3">
                  <VolumeX size={18} className="text-red-accent" />
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="text-sm-plus font-semibold text-text-primary">
                      This song is muted because you flagged it
                    </span>
                    <span className="text-xs-plus text-text-muted">
                      Ends in {formatTimeRemaining(remainingSeconds)}
                    </span>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={clearMuteUntilNext}
                  className="flex w-full max-w-72 cursor-pointer items-center gap-3 rounded-xl border border-yellow-accent/40 bg-yellow-accent/10 px-4 py-3 text-left transition-colors hover:bg-yellow-accent/15"
                  aria-label="Unmute now and clear scheduled mute"
                >
                  <VolumeX size={18} className="text-yellow-accent" />
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="text-sm-plus font-semibold text-text-primary">
                      This song is muted until next song
                    </span>
                    <span className="text-xs-plus text-text-muted">
                      Ends in {formatTimeRemaining(remainingSeconds)} - tap to unmute
                    </span>
                  </div>
                </button>
              )
            ) : (
              <>
                {/* Listen/mute button - fullscreen */}
                <button
                  type="button"
                  onClick={handleCenterControl}
                  disabled={!song}
                  className="flex h-14 w-14 cursor-pointer items-center justify-center rounded-full bg-green-accent transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-30"
                  aria-label={listenLabel}
                >
                  {isBuffering ? (
                    <VinylDoodle className="h-6 w-6 text-page-bg" />
                  ) : isIdle ? (
                    <EarOff size={24} className="text-page-bg" />
                  ) : isMuted || volume === 0 ? (
                    <EarOff size={24} className="text-page-bg" />
                  ) : (
                    <Headphones size={24} className="text-page-bg" />
                  )}
                </button>

                {/* Volume + mute-until-next */}
                <div className="flex w-full max-w-72 flex-col items-center gap-3">
                  <VolumeControl
                    volume={volume}
                    isMuted={isMuted}
                    onVolumeChange={handleVolumeChange}
                    onMuteToggle={handleMuteToggle}
                    disabled={!song}
                  />
                  <button
                    type="button"
                    onClick={toggleMuteUntilNext}
                    disabled={!song || isIdle}
                    className={`flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                      muteUntilNext
                        ? "bg-yellow-accent/20 text-yellow-accent"
                        : "bg-surface-elevated text-text-muted hover:bg-surface-hover"
                    }`}
                    aria-label={
                      muteUntilNext ? "Cancel mute until next song" : "Mute until next song"
                    }
                  >
                    <BellOff size={12} />
                    {muteUntilNext ? "Muted til next song" : "Mute til next song"}
                  </button>
                  {song && skipFeatureEnabled && (
                    <LuckySkipButton
                      songId={song.id}
                      skipUsed={skipUsed}
                      onSkip={onSkip}
                      isPending={isSkipPending}
                    />
                  )}
                </div>
              </>
            )}

            {/* Admin broadcast controls */}
            {isAdmin && song && onPauseBroadcast && onResumeBroadcast && onStopBroadcast && (
              <div className="grid w-full max-w-72 grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={song.stream_state === "paused" ? onResumeBroadcast : onPauseBroadcast}
                  disabled={isBroadcastControlPending || isPreparing}
                  className="flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-border bg-surface-elevated px-3 py-2.5 text-xs font-semibold text-text-primary transition-colors hover:bg-surface-hover disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {song.stream_state === "paused" ? <Play size={14} /> : <Pause size={14} />}
                  <span>{song.stream_state === "paused" ? "Resume" : "Pause"}</span>
                </button>
                {onNextSong && (
                  <button
                    type="button"
                    onClick={onNextSong}
                    disabled={isBroadcastControlPending || isSongSwitchPending}
                    className="flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-border bg-surface-elevated px-3 py-2.5 text-xs font-semibold text-text-primary transition-colors hover:bg-surface-hover disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <SkipForward size={14} />
                    <span>Next</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onStopBroadcast}
                  disabled={isBroadcastControlPending}
                  className="flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-red-accent/40 bg-red-accent/10 px-3 py-2.5 text-xs font-semibold text-red-accent transition-colors hover:bg-red-accent/20 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Square size={12} />
                  <span>Stop</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  );
}

interface FullscreenReactionAreaProps {
  song: NowPlaying;
  reactions: ReactionGroup[];
  currentUserId: string | null;
  onToggleReaction: (songId: number, emoji: string) => void;
  isReactionPending: boolean;
}

function FullscreenReactionArea({
  song,
  reactions,
  currentUserId,
  onToggleReaction,
  isReactionPending,
}: FullscreenReactionAreaProps): ReactNode {
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: stopPropagation wrapper
    // biome-ignore lint/a11y/noStaticElementInteractions: stopPropagation wrapper
    <div className="group/reaction relative w-full max-w-72" onClick={(e) => e.stopPropagation()}>
      {currentUserId && (
        <div className="pointer-events-none opacity-0 group-hover/reaction:pointer-events-auto group-hover/reaction:opacity-100">
          <QuickReactPopover
            songId={song.id}
            onToggleReaction={onToggleReaction}
            isPending={isReactionPending}
          />
        </div>
      )}
      <ReactionBar
        songId={song.id}
        reactions={reactions}
        currentUserId={currentUserId}
        onToggleReaction={onToggleReaction}
        isPending={isReactionPending}
      />
    </div>
  );
}
