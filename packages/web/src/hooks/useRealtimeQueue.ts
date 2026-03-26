import type { LeaderboardEntry, RankedSong, Song } from "@music-player/shared";
import { SocketEvent } from "@music-player/shared";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { batchInvalidate } from "../lib/batched-invalidation.js";
import { isPlayAnimationActive } from "../lib/play-animation-guard.js";
import { socket } from "../lib/socket.js";

export function useRealtimeQueue(): { isOffline: boolean } {
  const queryClient = useQueryClient();
  const [isOffline, setIsOffline] = useState(false);

  useEffect(() => {
    function onQueueUpdated(_songs: RankedSong[]): void {
      batchInvalidate(queryClient, ["playlist-today"]);
      batchInvalidate(queryClient, ["dashboard-stats"]);
    }

    function onSongAdded(_song: Song): void {
      batchInvalidate(queryClient, ["songs-today"]);
      batchInvalidate(queryClient, ["songs", "today-count"]);
    }

    function onSongRemoved(_payload: { songId: string; reason: string }): void {
      batchInvalidate(queryClient, ["songs-today"]);
      batchInvalidate(queryClient, ["playlist-today"]);
    }

    function onQueueReset(_payload: { date: string }): void {
      batchInvalidate(queryClient, ["playlist-today"]);
      batchInvalidate(queryClient, ["songs-today"]);
    }

    function onLeaderboardUpdated(_entries: LeaderboardEntry[]): void {
      batchInvalidate(queryClient, ["leaderboard-rankings"]);
      batchInvalidate(queryClient, ["leaderboard-achievements"]);
    }

    function onNowPlayingChanged(song: RankedSong | null): void {
      if (!song) {
        queryClient.setQueryData(["now-playing"], null);
      }
      // Skip redundant refetch when the local play controller already set
      // the optimistic state — avoids a render mid-layout-animation.
      if (isPlayAnimationActive()) return;
      batchInvalidate(queryClient, ["now-playing"]);
    }

    function onAudioFinished(): void {
      // useAudioStream handles audio:finished and invalidates ["now-playing"].
      // Only update playlist here to avoid double-fetching now-playing.
      queryClient.setQueryData(["now-playing"], null);
      batchInvalidate(queryClient, ["playlist-today"]);
    }

    function onFlaggedUpdated(): void {
      batchInvalidate(queryClient, ["admin-flagged-songs"]);
    }

    function onBlacklistUpdated(): void {
      batchInvalidate(queryClient, ["blacklisted-songs"]);
      batchInvalidate(queryClient, ["blocked-genres"]);
    }

    function onUsersUpdated(): void {
      batchInvalidate(queryClient, ["admin-users"]);
    }

    function onConnect(): void {
      setIsOffline(false);
      // Reconnect — refresh core queries. Batched so they go as one round.
      batchInvalidate(queryClient, ["playlist-today"]);
      batchInvalidate(queryClient, ["now-playing"]);
      batchInvalidate(queryClient, ["dashboard-stats"]);
      batchInvalidate(queryClient, ["songs-today"]);
      batchInvalidate(queryClient, ["songs", "today-count"]);
    }

    function onDisconnect(): void {
      setIsOffline(true);
    }

    function onConnectError(): void {
      setIsOffline(true);
    }

    socket.on(SocketEvent.QUEUE_UPDATED, onQueueUpdated);
    socket.on(SocketEvent.SONG_ADDED, onSongAdded);
    socket.on(SocketEvent.SONG_REMOVED, onSongRemoved);
    socket.on(SocketEvent.QUEUE_RESET, onQueueReset);
    socket.on(SocketEvent.LEADERBOARD_UPDATED, onLeaderboardUpdated);
    socket.on(SocketEvent.NOWPLAYING_CHANGED, onNowPlayingChanged);
    // AUDIO_READY and AUDIO_ERROR are handled by useAudioStream — no need to
    // duplicate invalidations here.  Only AUDIO_FINISHED is needed for the
    // playlist-today refetch.
    socket.on(SocketEvent.AUDIO_FINISHED, onAudioFinished);
    socket.on(SocketEvent.FLAGGED_UPDATED, onFlaggedUpdated);
    socket.on(SocketEvent.BLACKLIST_UPDATED, onBlacklistUpdated);
    socket.on(SocketEvent.USERS_UPDATED, onUsersUpdated);
    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    socket.on("connect_error", onConnectError);

    return () => {
      socket.off(SocketEvent.QUEUE_UPDATED, onQueueUpdated);
      socket.off(SocketEvent.SONG_ADDED, onSongAdded);
      socket.off(SocketEvent.SONG_REMOVED, onSongRemoved);
      socket.off(SocketEvent.QUEUE_RESET, onQueueReset);
      socket.off(SocketEvent.LEADERBOARD_UPDATED, onLeaderboardUpdated);
      socket.off(SocketEvent.NOWPLAYING_CHANGED, onNowPlayingChanged);
      socket.off(SocketEvent.AUDIO_FINISHED, onAudioFinished);
      socket.off(SocketEvent.FLAGGED_UPDATED, onFlaggedUpdated);
      socket.off(SocketEvent.BLACKLIST_UPDATED, onBlacklistUpdated);
      socket.off(SocketEvent.USERS_UPDATED, onUsersUpdated);
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
      socket.off("connect_error", onConnectError);
    };
  }, [queryClient]);

  return { isOffline };
}
