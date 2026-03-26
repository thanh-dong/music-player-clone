import type { NowPlaying, PlaylistResponse } from "@music-player/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { markPlayAnimationActive } from "../lib/play-animation-guard.js";
import { playSong } from "../lib/playlist.js";

function isOutsideScheduleError(err: Error): boolean {
  return err.message === "Outside scheduled playback window";
}

interface UsePlayControllerReturn {
  /** Start playing a specific song. Only call after schedule check passes. */
  play: (
    songId: number,
    options?: { forceReplay?: boolean; forceOutsideSchedule?: boolean },
  ) => void;
  /** Whether a play request is in-flight */
  isLoading: boolean;
  /** The song ID currently being requested */
  pendingSongId: number | null;
  /** Last play error message */
  errorMessage: string | null;
  /** Song ID waiting for outside-schedule confirmation */
  outsideSchedulePendingSongId: number | null;
  /** Queue a song for outside-schedule confirmation without calling the API */
  requestOutsideScheduleConfirm: (songId: number) => void;
  /** Confirm playing the pending song outside the schedule */
  confirmOutsideSchedule: () => void;
  /** Cancel playing outside the schedule */
  cancelOutsideSchedule: () => void;
}

export function usePlayController(): UsePlayControllerReturn {
  const queryClient = useQueryClient();
  const [outsideSchedulePendingSongId, setOutsideSchedulePendingSongId] = useState<number | null>(
    null,
  );

  const mutation = useMutation({
    mutationFn: ({
      songId,
      forceReplay,
      forceOutsideSchedule,
    }: {
      songId: number;
      forceReplay?: boolean;
      forceOutsideSchedule?: boolean;
    }) =>
      playSong({
        data: {
          song_id: songId,
          force_replay: forceReplay,
          force_outside_schedule: forceOutsideSchedule,
        },
      }),
    onMutate: async ({ songId }) => {
      // Cancel in-flight fetches so they don't overwrite our optimistic update
      await queryClient.cancelQueries({ queryKey: ["playlist-today"] });
      await queryClient.cancelQueries({ queryKey: ["now-playing"] });

      const prevPlaylist = queryClient.getQueryData<PlaylistResponse>(["playlist-today"]);
      const prevNowPlaying = queryClient.getQueryData<NowPlaying | null>(["now-playing"]);
      const oldNowPlayingId = prevNowPlaying?.id ?? null;

      // Both setQueryData calls run synchronously — React 18+ auto-batches
      // them into a single render cycle for the layout animation.
      if (prevPlaylist) {
        const clickedSong = prevPlaylist.songs.find((s) => s.id === songId);

        // Set now-playing to the clicked song immediately
        if (clickedSong) {
          queryClient.setQueryData<NowPlaying>(["now-playing"], {
            id: clickedSong.id,
            youtube_id: clickedSong.youtube_id,
            title: clickedSong.title,
            thumbnail_url: clickedSong.thumbnail_url,
            added_by_name: clickedSong.added_by_name,
            vote_count: clickedSong.vote_count,
            duration_seconds: clickedSong.duration_seconds,
            started_at_ms: null,
            stream_state: "processing",
          });
        }

        // Reset old now-playing song's votes (sink to bottom of queue).
        // Only create a new song object for the affected row.
        const needsReset = oldNowPlayingId !== null && oldNowPlayingId !== songId;
        if (needsReset) {
          const idx = prevPlaylist.songs.findIndex((s) => s.id === oldNowPlayingId);
          if (idx !== -1) {
            const updated = [...prevPlaylist.songs];
            updated[idx] = {
              ...updated[idx],
              vote_count: 0,
              user_voted: false,
              user_downvoted: false,
            };
            queryClient.setQueryData<PlaylistResponse>(["playlist-today"], {
              ...prevPlaylist,
              songs: updated,
            });
          }
        }
      }

      // Prevent the incoming NOWPLAYING_CHANGED socket event from
      // triggering a redundant refetch that would jank the layout animation.
      markPlayAnimationActive(600);

      return { prevPlaylist, prevNowPlaying };
    },
    onSuccess: (nowPlaying) => {
      // Server response confirms optimistic state — update with exact data
      queryClient.setQueryData(["now-playing"], nowPlaying);
      // Defer background refetches so they don't trigger re-renders
      // during the layout animation (300ms transition).
      setTimeout(() => {
        queryClient.invalidateQueries({ queryKey: ["playlist-today"] });
        queryClient.invalidateQueries({ queryKey: ["dashboard-stats"] });
      }, 350);
    },
    onError: (_err: Error, vars, context) => {
      // Rollback optimistic update (unconditional)
      if (context?.prevPlaylist !== undefined) {
        queryClient.setQueryData(["playlist-today"], context.prevPlaylist);
      }
      if (context?.prevNowPlaying !== undefined) {
        queryClient.setQueryData(["now-playing"], context.prevNowPlaying);
      }
      // Outside-schedule: surface for confirm dialog, don't log
      if (isOutsideScheduleError(_err)) {
        setOutsideSchedulePendingSongId(vars.songId);
        return;
      }
      console.error("[play-controller] Failed to play song:", _err.message);
    },
  });

  const currentErrorIsOutsideSchedule =
    mutation.error !== null && isOutsideScheduleError(mutation.error);

  return {
    play: (songId: number, options?: { forceReplay?: boolean; forceOutsideSchedule?: boolean }) => {
      mutation.mutate({
        songId,
        forceReplay: options?.forceReplay,
        forceOutsideSchedule: options?.forceOutsideSchedule,
      });
    },
    requestOutsideScheduleConfirm: (songId: number) => {
      setOutsideSchedulePendingSongId(songId);
    },
    isLoading: mutation.isPending,
    pendingSongId: mutation.isPending ? (mutation.variables?.songId ?? null) : null,
    errorMessage:
      currentErrorIsOutsideSchedule || mutation.error === null
        ? null
        : mutation.error instanceof Error
          ? mutation.error.message
          : null,
    outsideSchedulePendingSongId,
    confirmOutsideSchedule: () => {
      if (outsideSchedulePendingSongId === null) return;
      const id = outsideSchedulePendingSongId;
      setOutsideSchedulePendingSongId(null);
      mutation.mutate({ songId: id, forceOutsideSchedule: true });
    },
    cancelOutsideSchedule: () => setOutsideSchedulePendingSongId(null),
  };
}
