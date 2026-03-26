import { REALTIME_POLL_INTERVAL_MS, SocketEvent } from "@music-player/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, redirect, useRouteContext } from "@tanstack/react-router";
import { Disc3, EarOff, Headphones, Loader2, Moon, Slack, Sun } from "lucide-react";
import type { ReactNode } from "react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ThumbnailDisk } from "../components/ThumbnailDisk.js";
import { VolumeControl } from "../components/VolumeControl.js";
import { useAudioStream } from "../hooks/useAudioStream.js";
import { useListeners } from "../hooks/useListeners.js";
import { useMediaSession } from "../hooks/useMediaSession.js";
import { useTheme } from "../hooks/useTheme.js";
import { formatDuration } from "../lib/format.js";
import { getOrCreateGuestListener } from "../lib/guest-listener.js";
import { fetchPublicNowPlaying, fetchPublicUpNext } from "../lib/playlist.js";
import { socket } from "../lib/socket.js";
import {
  persistStoredLastNonZeroVolume,
  persistStoredVolume,
  readStoredLastNonZeroVolume,
  readStoredVolume,
  VOLUME_CHANGED_EVENT,
} from "../lib/volume.js";

export const Route = createFileRoute("/radio")({
  beforeLoad: ({ context }) => {
    if (context.user) {
      throw redirect({ to: "/" });
    }
  },
  component: RadioPage,
});

function getBestThumbnail(youtubeId: string, thumbnailUrl: string | null): string {
  if (thumbnailUrl) {
    return thumbnailUrl;
  }

  return `https://img.youtube.com/vi/${youtubeId}/hqdefault.jpg`;
}

export function RadioPage(): ReactNode {
  const { user } = useRouteContext({ from: "__root__" });
  const { theme, toggleTheme } = useTheme();
  const [guestListener, setGuestListener] = useState(() => getOrCreateGuestListener());
  const [volume, setVolumeState] = useState(() => readStoredVolume() ?? 1);
  const [isMutedByControl, setIsMutedByControl] = useState(() => (readStoredVolume() ?? 1) === 0);
  const [lastNonZeroVolume, setLastNonZeroVolume] = useState(() => {
    const stored = readStoredLastNonZeroVolume();
    return stored !== null && stored > 0 ? stored : 1;
  });
  const queryClient = useQueryClient();
  const { data: song, isPending } = useQuery({
    queryKey: ["radio-now-playing"],
    queryFn: () => fetchPublicNowPlaying(),
    staleTime: REALTIME_POLL_INTERVAL_MS,
  });
  const { data: upNext } = useQuery({
    queryKey: ["radio-up-next"],
    queryFn: () => fetchPublicUpNext(),
    staleTime: REALTIME_POLL_INTERVAL_MS,
    enabled: Boolean(song),
  });

  const { streamState, currentTime, setVolume, startListening } = useAudioStream(song ?? null);

  const listenerUser = useMemo(
    () =>
      user
        ? {
            slack_id: user.slack_id,
            display_name: user.display_name,
            avatar_url: user.avatar_url,
            avatar_style: user.avatar_style,
          }
        : guestListener,
    [user, guestListener],
  );

  useListeners({
    streamState,
    user: listenerUser,
    isDemo: false,
    nowPlaying: song !== undefined && song !== null,
  });

  useEffect(() => {
    if (guestListener) return;
    setGuestListener(getOrCreateGuestListener());
  }, [guestListener]);

  useEffect(() => {
    if (streamState === "idle") {
      setIsMutedByControl(false);
    }
  }, [streamState]);

  // Sync volume from localStorage (cross-tab and cross-component)
  useEffect(() => {
    function syncVolumeFromStorage(): void {
      const storedVolume = readStoredVolume();
      if (storedVolume === null) return;
      setVolumeState(storedVolume);
      setIsMutedByControl(storedVolume === 0);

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

  useEffect(() => {
    if (isMutedByControl) {
      setVolume(0);
      return;
    }
    setVolume(volume);
  }, [volume, isMutedByControl, setVolume]);

  useEffect(() => {
    const invalidateNowPlaying = (): void => {
      queryClient.invalidateQueries({ queryKey: ["radio-now-playing"] });
      queryClient.invalidateQueries({ queryKey: ["radio-up-next"] });
    };

    socket.on(SocketEvent.NOWPLAYING_CHANGED, invalidateNowPlaying);
    socket.on(SocketEvent.AUDIO_READY, invalidateNowPlaying);
    socket.on(SocketEvent.AUDIO_PAUSED, invalidateNowPlaying);
    socket.on(SocketEvent.AUDIO_SEEKED, invalidateNowPlaying);
    socket.on(SocketEvent.AUDIO_FINISHED, invalidateNowPlaying);
    socket.on(SocketEvent.QUEUE_UPDATED, invalidateNowPlaying);
    socket.on(SocketEvent.SONG_ADDED, invalidateNowPlaying);
    socket.on(SocketEvent.SONG_REMOVED, invalidateNowPlaying);
    socket.on(SocketEvent.LISTENERS_UPDATED, invalidateNowPlaying);
    socket.on("connect", invalidateNowPlaying);

    return () => {
      socket.off(SocketEvent.NOWPLAYING_CHANGED, invalidateNowPlaying);
      socket.off(SocketEvent.AUDIO_READY, invalidateNowPlaying);
      socket.off(SocketEvent.AUDIO_PAUSED, invalidateNowPlaying);
      socket.off(SocketEvent.AUDIO_SEEKED, invalidateNowPlaying);
      socket.off(SocketEvent.AUDIO_FINISHED, invalidateNowPlaying);
      socket.off(SocketEvent.QUEUE_UPDATED, invalidateNowPlaying);
      socket.off(SocketEvent.SONG_ADDED, invalidateNowPlaying);
      socket.off(SocketEvent.SONG_REMOVED, invalidateNowPlaying);
      socket.off(SocketEvent.LISTENERS_UPDATED, invalidateNowPlaying);
      socket.off("connect", invalidateNowPlaying);
    };
  }, [queryClient]);

  const handleListenClick = useCallback((): void => {
    if (!song) return;

    if (streamState === "idle") {
      const restored = volume > 0 ? volume : Math.max(lastNonZeroVolume, 0.05);
      setVolumeState(restored);
      persistStoredVolume(restored);
      setIsMutedByControl(false);
      startListening();
      return;
    }

    if (isMutedByControl) {
      const restored = Math.max(lastNonZeroVolume, 0.05);
      setVolumeState(restored);
      persistStoredVolume(restored);
      setIsMutedByControl(false);
      return;
    }

    setIsMutedByControl(true);
    setVolumeState(0);
    persistStoredVolume(0);
  }, [song, streamState, startListening, isMutedByControl, volume, lastNonZeroVolume]);

  const handleVolumeChange = useCallback((nextVolume: number): void => {
    setVolumeState(nextVolume);
    setIsMutedByControl(nextVolume === 0);
    persistStoredVolume(nextVolume);
    if (nextVolume > 0) {
      setLastNonZeroVolume(nextVolume);
      persistStoredLastNonZeroVolume(nextVolume);
    }
  }, []);

  const handleMuteToggle = useCallback((): void => {
    if (isMutedByControl || volume === 0) {
      const restored = Math.max(lastNonZeroVolume, 0.05);
      setIsMutedByControl(false);
      setVolumeState(restored);
      persistStoredVolume(restored);
      return;
    }

    setIsMutedByControl(true);
    setVolumeState(0);
    persistStoredVolume(0);
  }, [isMutedByControl, volume, lastNonZeroVolume]);

  const thumbnail = useMemo(() => {
    if (!song) return null;
    return getBestThumbnail(song.youtube_id, song.thumbnail_url);
  }, [song]);

  const upNextThumbnail = useMemo(() => {
    if (!upNext) return null;
    return upNext.thumbnail_url ?? `https://img.youtube.com/vi/${upNext.youtube_id}/mqdefault.jpg`;
  }, [upNext]);

  const isPlaying = streamState === "playing";
  const isBuffering = streamState === "buffering";
  const isIdle = streamState === "idle";
  const isKaraokeMode = Boolean(song?.karaoke_active);
  const listenAriaLabel = isIdle ? "Start listening" : isMutedByControl ? "Unmute" : "Mute";
  const duration = song?.duration_seconds ?? 0;
  const progress = duration > 0 ? Math.min(currentTime / duration, 1) : 0;
  const showProgress = Boolean(song && duration > 0);

  useMediaSession({
    song: song
      ? {
          title: song.title,
          addedByName: song.added_by_name,
          youtubeId: song.youtube_id,
          thumbnailUrl: song.thumbnail_url,
        }
      : null,
    isPlaying,
    isMuted: isMutedByControl,
    isAdmin: false,
    currentTime,
    durationSeconds: duration,
    onMuteToggle: handleListenClick,
    onNextSong: null,
    onSeek: null,
  });

  return (
    <div className="relative flex min-h-dvh w-full flex-col overflow-hidden bg-page-bg p-4 sm:items-center sm:justify-center sm:p-6">
      {thumbnail && (
        <>
          <div
            className="absolute inset-0 scale-105 bg-cover bg-center opacity-80 blur-xl"
            style={{ backgroundImage: `url(${thumbnail})` }}
          />
          <div className="absolute inset-0 bg-page-bg/45" />
        </>
      )}

      <div className="relative z-10 flex w-full max-w-4xl flex-1 flex-col items-center justify-center gap-4 rounded-2xl border border-border/85 bg-surface/92 p-5 shadow-2xl sm:flex-none sm:gap-6 sm:p-6 md:gap-8 md:p-10">
        <button
          type="button"
          onClick={toggleTheme}
          className="absolute top-4 right-4 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-surface shadow-2xs transition-colors hover:bg-surface-hover"
          aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
        >
          {theme === "dark" ? (
            <Sun className="h-4 w-4 text-accent-primary" />
          ) : (
            <Moon className="h-4 w-4 text-text-secondary" />
          )}
        </button>
        {!user && guestListener && (
          <div className="flex items-center gap-2 sm:hidden">
            {guestListener.avatar_url ? (
              <img
                src={guestListener.avatar_url}
                alt={guestListener.display_name}
                className="h-6 w-6 shrink-0 rounded-full object-cover"
              />
            ) : (
              <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-surface-elevated text-xs font-semibold text-text-muted">
                {guestListener.display_name.charAt(0).toUpperCase()}
              </div>
            )}
            <span className="break-all text-xs font-medium text-text-secondary">
              Listening as {guestListener.display_name}
            </span>
          </div>
        )}

        <ThumbnailDisk
          thumbnailUrl={thumbnail}
          title={song?.title ?? "Now playing"}
          spin={isPlaying}
          size="lg"
        />

        <div className="flex w-full flex-col items-center gap-4 text-center">
          <div className="flex items-center gap-2">
            <span
              className={`h-2 w-2 rounded-full ${isKaraokeMode || isPlaying ? "bg-green-accent" : "bg-text-muted"}`}
            />
            <span className="text-xs font-bold tracking-[1px] text-text-secondary">
              {isKaraokeMode ? "KARAOKE MODE ON" : isPlaying ? "LIVE" : "STANDBY"}
            </span>
          </div>

          <div className="space-y-1.5">
            <h1 className="font-jakarta text-xl font-bold text-text-primary sm:text-2xl md:text-4xl">
              {song?.title ?? (isPending ? "Loading stream..." : "No live broadcast right now")}
            </h1>
            {song && (
              <p className="text-sm text-text-secondary md:text-lg">
                Added by @{song.added_by_name}
              </p>
            )}
          </div>

          {showProgress && !isKaraokeMode && (
            <div className="w-full max-w-xl">
              <div className="mb-1 h-2 w-full overflow-hidden rounded-full bg-surface-elevated">
                <div
                  className="h-full rounded-full bg-green-accent transition-[width] duration-200"
                  style={{ width: `${progress * 100}%` }}
                />
              </div>
              <div className="flex items-center justify-between font-mono text-xs text-text-muted">
                <span>{formatDuration(Math.floor(currentTime))}</span>
                <span>{formatDuration(duration)}</span>
              </div>
            </div>
          )}

          {isKaraokeMode ? (
            <div className="mt-2 flex w-full max-w-xl flex-col items-center gap-3 rounded-2xl border border-border bg-surface-elevated/60 px-5 py-4 text-center">
              <p className="text-sm font-semibold text-text-primary">Please login to use karaoke</p>
              <a
                href="/login"
                className="flex items-center justify-center gap-1.5 rounded-full border border-border bg-surface px-4 py-2 text-xs font-semibold text-text-primary transition-colors hover:bg-surface-hover"
              >
                <Slack size={12} />
                Login with Slack
              </a>
            </div>
          ) : (
            <>
              <div className="mt-2 flex items-center gap-3">
                <button
                  type="button"
                  onClick={handleListenClick}
                  disabled={!song}
                  className="flex h-11 cursor-pointer items-center justify-center gap-2 rounded-xl bg-green-accent px-5 text-sm font-semibold text-page-bg transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
                  aria-label={listenAriaLabel}
                >
                  {isBuffering ? (
                    <Loader2 size={16} className="animate-spin" />
                  ) : isIdle || isMutedByControl ? (
                    <EarOff size={16} />
                  ) : (
                    <Headphones size={16} />
                  )}
                  <span>
                    {isIdle ? "Start listening" : isMutedByControl ? "Unmute" : "Listening"}
                  </span>
                </button>
              </div>

              <VolumeControl
                volume={volume}
                isMuted={isMutedByControl}
                onVolumeChange={handleVolumeChange}
                onMuteToggle={handleMuteToggle}
                disabled={!song}
              />
            </>
          )}

          {song && (
            <div className="mt-3 flex w-full max-w-xl items-center gap-3 rounded-xl border border-border bg-surface-elevated/60 p-3">
              {upNextThumbnail ? (
                <img
                  src={upNextThumbnail}
                  alt={upNext?.title ?? "Up next"}
                  className="h-12 w-12 rounded-md object-cover"
                />
              ) : (
                <div className="flex h-12 w-12 items-center justify-center rounded-md bg-surface">
                  <Disc3 size={18} className="text-text-muted" />
                </div>
              )}
              <div className="min-w-0 flex-1 text-left">
                <p className="text-xs uppercase tracking-[1px] text-text-muted">Up Next</p>
                <p className="truncate text-sm font-semibold text-text-primary">
                  {upNext?.title ?? "Queue is empty"}
                </p>
                <p className="truncate text-xs text-text-secondary">
                  {upNext ? `by @${upNext.added_by_name}` : "Waiting for next song"}
                </p>
              </div>
            </div>
          )}
        </div>

        {(!user || guestListener) && (
          <div className="flex w-full flex-col gap-2 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
            {!user && guestListener ? (
              <div className="hidden items-center gap-2 sm:flex">
                {guestListener.avatar_url ? (
                  <img
                    src={guestListener.avatar_url}
                    alt={guestListener.display_name}
                    className="h-6 w-6 shrink-0 rounded-full object-cover"
                  />
                ) : (
                  <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-surface-elevated text-xs font-semibold text-text-muted">
                    {guestListener.display_name.charAt(0).toUpperCase()}
                  </div>
                )}
                <span className="break-all text-xs font-medium text-text-secondary">
                  Listening as {guestListener.display_name}
                </span>
              </div>
            ) : (
              <div />
            )}

            {!user && !isKaraokeMode && (
              <a
                href="/login"
                className="flex w-full items-center justify-center gap-1.5 rounded-full border border-border bg-surface-elevated px-3 py-1.5 text-xs font-semibold text-text-primary transition-colors hover:bg-surface-hover sm:w-auto sm:justify-start"
              >
                <Slack size={12} />
                Login with Slack
              </a>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
