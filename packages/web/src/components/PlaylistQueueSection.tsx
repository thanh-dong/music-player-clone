import type {
  PlaybackScheduleConfig,
  PlaylistResponse,
  PlaylistSong,
  ReactionsUpdatedPayload,
} from "@music-player/shared";
import { SocketEvent } from "@music-player/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowUpDown, ChevronDown, ThumbsUp } from "lucide-react";
import type { ReactNode } from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePlayController } from "../hooks/usePlayController.js";
import { fetchSchedule, removeSong as removeAdminSong, reorderQueue } from "../lib/admin.js";
import { requestAutoStartAudio } from "../lib/audio-autostart.js";
import { blockSong } from "../lib/blacklist.js";
import { flagSong, unflagSong } from "../lib/flags.js";
import { muteSong, unmuteSong } from "../lib/muted-songs.js";
import { toggleReaction } from "../lib/reactions.js";
import { socket } from "../lib/socket.js";
import { removeSong as removeOwnSong } from "../lib/songs.js";
import {
  addSongToUserPlaylist,
  createUserPlaylist,
  listUserPlaylists,
} from "../lib/user-playlists.js";
import { toggleVote } from "../lib/voting.js";
import { DangerConfirmModal } from "./DangerConfirmModal.js";
import { DancingCupDoodle, EmptyBoxDoodle, VinylDoodle } from "./doodles/index.js";
import { FallbackBanner } from "./FallbackBanner.js";
import { emitLocalReaction } from "./FloatingReactionLayer.js";
import { ModalOverlay } from "./ModalOverlay.js";
import { MutationErrorBanner } from "./MutationErrorBanner.js";
import { PlaylistQueueRow } from "./PlaylistQueueRow.js";
import { ReplayConfirmModal } from "./ReplayConfirmModal.js";
import { SwitchSongConfirmModal } from "./SwitchSongConfirmModal.js";

type QueueViewFilter = "all" | "queued" | "played" | "mine";

function isWithinScheduleNow(schedule: PlaybackScheduleConfig): boolean {
  if (!schedule.enabled) return true;
  if (schedule.windows.length === 0) return false;
  try {
    const localNow = new Date(new Date().toLocaleString("en-US", { timeZone: schedule.timezone }));
    const cur = localNow.getHours() * 60 + localNow.getMinutes();
    return schedule.windows.some((w) => {
      const [sh = 0, sm = 0] = w.start_time.split(":").map(Number);
      const [eh = 0, em = 0] = w.end_time.split(":").map(Number);
      return cur >= sh * 60 + sm && cur < eh * 60 + em;
    });
  } catch {
    return true;
  }
}

const filterConfig: Record<
  QueueViewFilter,
  {
    label: string;
    borderColor: string;
    bgColor: string;
    textColor: string;
    dotColor: string;
  }
> = {
  all: {
    label: "All",
    borderColor: "border-green-accent",
    bgColor: "bg-green-accent/10",
    textColor: "text-green-accent",
    dotColor: "bg-green-accent",
  },
  queued: {
    label: "Queue",
    borderColor: "border-rose-accent",
    bgColor: "bg-rose-accent/10",
    textColor: "text-rose-accent",
    dotColor: "bg-rose-accent",
  },
  played: {
    label: "Played",
    borderColor: "border-yellow-accent",
    bgColor: "bg-yellow-accent/10",
    textColor: "text-yellow-accent",
    dotColor: "bg-yellow-accent",
  },
  mine: {
    label: "Mine",
    borderColor: "border-blue-accent",
    bgColor: "bg-blue-accent/10",
    textColor: "text-blue-accent",
    dotColor: "bg-blue-accent",
  },
};

interface PlaylistQueueSectionProps {
  data: PlaylistResponse | undefined;
  userId: string | undefined;
  isAdmin: boolean;
  nowPlayingId: number | null;
  nowPlayingStreamState: string | null;
}

export function PlaylistQueueSection({
  data,
  userId,
  isAdmin,
  nowPlayingId: nowPlayingIdProp,
  nowPlayingStreamState,
}: PlaylistQueueSectionProps): ReactNode {
  const queryClient = useQueryClient();
  const {
    play,
    pendingSongId,
    outsideSchedulePendingSongId,
    requestOutsideScheduleConfirm,
    confirmOutsideSchedule,
    cancelOutsideSchedule,
  } = usePlayController();

  // Fetch schedule so we can gate manual play before touching any mutations.
  const { data: schedule } = useQuery<PlaybackScheduleConfig>({
    queryKey: ["admin", "schedule"],
    queryFn: () => fetchSchedule(),
    enabled: isAdmin,
    staleTime: 30_000,
  });

  const voteMutation = useMutation({
    mutationFn: (songId: number) => toggleVote({ data: { song_id: songId, vote_type: 1 } }),
    onMutate: async (songId) => {
      await queryClient.cancelQueries({ queryKey: ["playlist-today"] });
      const prev = queryClient.getQueryData<PlaylistResponse>(["playlist-today"]);
      if (prev) {
        queryClient.setQueryData<PlaylistResponse>(["playlist-today"], {
          ...prev,
          songs: prev.songs.map((s) => {
            if (s.id !== songId) return s;
            const wasDownvoted = s.user_downvoted;
            const toggled = !s.user_voted;
            return {
              ...s,
              user_voted: toggled,
              user_downvoted: false,
              vote_count: toggled ? s.vote_count + 1 + (wasDownvoted ? 1 : 0) : s.vote_count - 1,
            };
          }),
        });
      }
      return { prev };
    },
    onError: (_err, _songId, context) => {
      if (context?.prev !== undefined) {
        queryClient.setQueryData(["playlist-today"], context.prev);
      }
      setMutationError("Failed to toggle vote. Please try again.");
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["playlist-today"] });
    },
  });

  const downvoteMutation = useMutation({
    mutationFn: (songId: number) => toggleVote({ data: { song_id: songId, vote_type: -1 } }),
    onMutate: async (songId) => {
      await queryClient.cancelQueries({ queryKey: ["playlist-today"] });
      const prev = queryClient.getQueryData<PlaylistResponse>(["playlist-today"]);
      if (prev) {
        queryClient.setQueryData<PlaylistResponse>(["playlist-today"], {
          ...prev,
          songs: prev.songs.map((s) => {
            if (s.id !== songId) return s;
            const wasUpvoted = s.user_voted;
            const toggled = !s.user_downvoted;
            return {
              ...s,
              user_downvoted: toggled,
              user_voted: false,
              vote_count: toggled ? s.vote_count - 1 - (wasUpvoted ? 1 : 0) : s.vote_count + 1,
            };
          }),
        });
      }
      return { prev };
    },
    onError: (_err, _songId, context) => {
      if (context?.prev !== undefined) {
        queryClient.setQueryData(["playlist-today"], context.prev);
      }
      setMutationError("Failed to toggle downvote. Please try again.");
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["playlist-today"] });
    },
  });

  const flagMutation = useMutation({
    mutationFn: ({ song_id, reason }: { song_id: number; reason?: string }) =>
      flagSong({ data: { song_id, reason } }),
    onSuccess: (result, { song_id }) => {
      queryClient.setQueryData(["playlist-today"], (old: PlaylistResponse | undefined) => {
        if (!old) return old;
        if (result.suspended) {
          return { ...old, songs: old.songs.filter((s) => s.id !== song_id) };
        }
        return {
          ...old,
          songs: old.songs.map((s) => (s.id === song_id ? { ...s, user_flagged: true } : s)),
        };
      });
    },
    onError: () => {
      setMutationError("Failed to flag song. Please try again.");
    },
  });

  const unflagMutation = useMutation({
    mutationFn: ({ song_id }: { song_id: number }) => unflagSong({ data: { song_id } }),
    onSuccess: (_result, { song_id }) => {
      queryClient.setQueryData(["playlist-today"], (old: PlaylistResponse | undefined) => {
        if (!old) return old;
        return {
          ...old,
          songs: old.songs.map((s) => (s.id === song_id ? { ...s, user_flagged: false } : s)),
        };
      });
    },
    onError: () => {
      setMutationError("Failed to unflag song. Please try again.");
    },
  });

  const removeMutation = useMutation({
    mutationFn: ({ songId, isAdminRemoval }: { songId: number; isAdminRemoval: boolean }) =>
      isAdminRemoval
        ? removeAdminSong({ data: { song_id: songId } })
        : removeOwnSong({ data: { song_id: songId } }),
    onMutate: async ({ songId }) => {
      await queryClient.cancelQueries({ queryKey: ["playlist-today"] });
      const prev = queryClient.getQueryData<PlaylistResponse>(["playlist-today"]);
      if (prev) {
        queryClient.setQueryData<PlaylistResponse>(["playlist-today"], {
          ...prev,
          songs: prev.songs.filter((s) => s.id !== songId),
        });
      }
      return { prev };
    },
    onError: (_err, _songId, context) => {
      if (context?.prev !== undefined) {
        queryClient.setQueryData(["playlist-today"], context.prev);
      }
      setMutationError("Failed to remove song. Please try again.");
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["playlist-today"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-stats"] });
      queryClient.invalidateQueries({ queryKey: ["songs", "today-count"] });
    },
  });

  const blockMutation = useMutation({
    mutationFn: ({ youtube_id, title: songTitle }: { youtube_id: string; title: string }) =>
      blockSong({ data: { youtube_id, title: songTitle } }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["playlist-today"] });
      queryClient.invalidateQueries({ queryKey: ["songs-today"] });
    },
    onError: () => {
      setMutationError("Failed to block song. Please try again.");
    },
  });

  const [replayCandidate, setReplayCandidate] = useState<PlaylistSong | null>(null);
  const [switchCandidate, setSwitchCandidate] = useState<PlaylistSong | null>(null);
  const [removeCandidate, setRemoveCandidate] = useState<PlaylistSong | null>(null);
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [viewFilter, setViewFilter] = useState<QueueViewFilter>("all");
  const [filterDropdownOpen, setFilterDropdownOpen] = useState(false);
  const [mutationError, setMutationError] = useState<string | null>(null);
  const { data: userPlaylists } = useQuery({
    queryKey: ["user-playlists"],
    queryFn: () => listUserPlaylists(),
  });
  const clearMutationError = useCallback((): void => setMutationError(null), []);
  const filterDropdownRef = useRef<HTMLDivElement>(null);
  const songs = data?.songs ?? [];
  const mutedYoutubeIds = data?.muted_youtube_ids ?? [];

  // Close filter dropdown on outside click
  useEffect(() => {
    if (!filterDropdownOpen) return;
    function handleClickOutside(e: MouseEvent): void {
      if (filterDropdownRef.current && !filterDropdownRef.current.contains(e.target as Node)) {
        setFilterDropdownOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [filterDropdownOpen]);

  const handlePlaySong = useCallback(
    (song: PlaylistSong): void => {
      if (pendingSongId === song.id) return;

      const isSameAsNowPlaying = nowPlayingIdProp === song.id;
      const isNowPlayingProcessing = isSameAsNowPlaying && nowPlayingStreamState === "processing";

      if (isNowPlayingProcessing) return;

      // Schedule check only when nothing is playing (standby mode).
      // If a song is already running, allow switching freely.
      if (!nowPlayingIdProp && schedule && !isWithinScheduleNow(schedule)) {
        requestOutsideScheduleConfirm(song.id);
        return;
      }

      if (isSameAsNowPlaying) {
        setReplayCandidate(song);
        return;
      }

      // Nothing currently playing — start directly, no confirmation needed
      if (!nowPlayingIdProp) {
        requestAutoStartAudio();
        play(song.id);
        return;
      }

      setSwitchCandidate(song);
    },
    [
      pendingSongId,
      nowPlayingIdProp,
      nowPlayingStreamState,
      schedule,
      requestOutsideScheduleConfirm,
      play,
    ],
  );

  const voteMutateRef = useRef(voteMutation.mutate);
  voteMutateRef.current = voteMutation.mutate;
  const downvoteMutateRef = useRef(downvoteMutation.mutate);
  downvoteMutateRef.current = downvoteMutation.mutate;
  const flagMutateRef = useRef(flagMutation.mutate);
  flagMutateRef.current = flagMutation.mutate;
  const unflagMutateRef = useRef(unflagMutation.mutate);
  unflagMutateRef.current = unflagMutation.mutate;

  const handleVote = useCallback((songId: number): void => {
    voteMutateRef.current(songId);
  }, []);

  const handleDownvote = useCallback((songId: number): void => {
    downvoteMutateRef.current(songId);
  }, []);

  const handleFlag = useCallback((songId: number, reason?: string): void => {
    flagMutateRef.current({ song_id: songId, reason });
  }, []);

  const handleUnflag = useCallback((songId: number): void => {
    unflagMutateRef.current({ song_id: songId });
  }, []);

  const muteMutation = useMutation({
    mutationFn: async ({
      youtubeId,
      isMuted,
      songId,
    }: {
      songId: number;
      youtubeId: string;
      isMuted: boolean;
    }) => {
      if (isMuted) {
        await unmuteSong({ data: { youtube_id: youtubeId } });
      } else {
        await muteSong({ data: { song_id: songId } });
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["playlist-today"] });
    },
    onError: () => {
      setMutationError("Failed to toggle mute. Please try again.");
    },
  });

  const songsRef = useRef(songs);
  songsRef.current = songs;
  const mutedYoutubeIdsRef = useRef(mutedYoutubeIds);
  mutedYoutubeIdsRef.current = mutedYoutubeIds;
  const muteMutateRef = useRef(muteMutation.mutate);
  muteMutateRef.current = muteMutation.mutate;

  const handleToggleMuteSchedule = useCallback((songId: number): void => {
    const song = songsRef.current.find((s) => s.id === songId);
    if (!song) return;
    const isMuted = mutedYoutubeIdsRef.current.includes(song.youtube_id);
    muteMutateRef.current({ songId, youtubeId: song.youtube_id, isMuted });
  }, []);

  const saveToPlaylistMutation = useMutation({
    mutationFn: ({ playlist_id, youtube_url }: { playlist_id: number; youtube_url: string }) =>
      addSongToUserPlaylist({ data: { playlist_id, youtube_url } }),
    onError: () => {
      setMutationError("Failed to save song to playlist. Please try again.");
    },
  });

  const saveToPlaylistMutateRef = useRef(saveToPlaylistMutation.mutate);
  saveToPlaylistMutateRef.current = saveToPlaylistMutation.mutate;

  const createAndSaveToPlaylistMutation = useMutation({
    mutationFn: async ({ name, youtube_url }: { name: string; youtube_url: string }) => {
      const playlist = await createUserPlaylist({ data: { name } });
      await addSongToUserPlaylist({ data: { playlist_id: playlist.id, youtube_url } });
      return playlist;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["user-playlists"] });
    },
    onError: () => {
      setMutationError("Failed to create playlist and save song. Please try again.");
    },
  });

  const createAndSaveMutateRef = useRef(createAndSaveToPlaylistMutation.mutate);
  createAndSaveMutateRef.current = createAndSaveToPlaylistMutation.mutate;

  const blockMutateRef = useRef(blockMutation.mutate);
  blockMutateRef.current = blockMutation.mutate;

  const handleBlockStable = useCallback((youtubeId: string, title: string): void => {
    blockMutateRef.current({ youtube_id: youtubeId, title });
  }, []);

  const handleSaveToPlaylist = useCallback((playlistId: number, youtubeId: string): void => {
    saveToPlaylistMutateRef.current({
      playlist_id: playlistId,
      youtube_url: `https://www.youtube.com/watch?v=${youtubeId}`,
    });
  }, []);

  const handleCreatePlaylistAndSave = useCallback((name: string, youtubeId: string): void => {
    createAndSaveMutateRef.current({
      name,
      youtube_url: `https://www.youtube.com/watch?v=${youtubeId}`,
    });
  }, []);

  const reactionMutation = useMutation({
    mutationFn: (params: { song_id: number; emoji: string }) => toggleReaction({ data: params }),
  });

  const reactionMutateRef = useRef(reactionMutation.mutate);
  reactionMutateRef.current = reactionMutation.mutate;

  const handleToggleReaction = useCallback((songId: number, emoji: string): void => {
    emitLocalReaction(songId, emoji);
    reactionMutateRef.current({ song_id: songId, emoji });
  }, []);

  // Listen for real-time reaction updates and patch the playlist cache.
  // Only mutate the specific song that changed to preserve object references
  // for unchanged rows, keeping their memo() intact and avoiding a full re-render.
  useEffect(() => {
    function handleReactionsUpdated(payload: ReactionsUpdatedPayload): void {
      queryClient.setQueryData<PlaylistResponse>(["playlist-today"], (old) => {
        if (!old) return old;
        const idx = old.songs.findIndex((s) => s.id === payload.song_id);
        if (idx === -1) return old;
        const existing = old.songs[idx];
        // Skip update if reactions are identical (same emojis & counts)
        const prev = existing.reactions;
        const next = payload.reactions;
        if (
          prev.length === next.length &&
          prev.every((r, i) => r.emoji === next[i].emoji && r.count === next[i].count)
        ) {
          return old;
        }
        // Mutate only the changed song; keep the rest as the same references
        const updated = [...old.songs];
        updated[idx] = { ...existing, reactions: next };
        return { ...old, songs: updated };
      });
    }

    socket.on(SocketEvent.REACTIONS_UPDATED, handleReactionsUpdated);
    return () => {
      socket.off(SocketEvent.REACTIONS_UPDATED, handleReactionsUpdated);
    };
  }, [queryClient]);

  const handleRemove = useCallback(
    (songId: number): void => {
      const song = songs.find((s) => s.id === songId);
      if (!song) return;
      setRemoveCandidate(song);
    },
    [songs],
  );

  const handleRequestRemove = useCallback((song: PlaylistSong): void => {
    setRemoveCandidate(song);
  }, []);

  const handleConfirmRemove = useCallback((): void => {
    if (!removeCandidate) return;
    const isOwnSong = removeCandidate.added_by === userId;
    if (!isAdmin && !isOwnSong) {
      setRemoveCandidate(null);
      return;
    }
    removeMutation.mutate({
      songId: removeCandidate.id,
      isAdminRemoval: isAdmin,
    });
    setRemoveCandidate(null);
  }, [isAdmin, removeCandidate, removeMutation, userId]);

  const totalVotes = useMemo(
    () => songs.reduce((sum, s) => sum + Math.max(0, s.vote_count), 0),
    [songs],
  );

  // Split now-playing from queue; skip client sort when server provides custom order
  const allSorted = useMemo(() => {
    if (data?.is_custom_order) return songs;
    return [...songs].sort((a, b) => {
      if (b.vote_count !== a.vote_count) return b.vote_count - a.vote_count;
      if (a.played !== b.played) return a.played ? 1 : -1;
      return a.created_at.localeCompare(b.created_at);
    });
  }, [songs, data?.is_custom_order]);
  const nowPlayingSong = useMemo(
    () => (nowPlayingIdProp !== null ? allSorted.find((s) => s.id === nowPlayingIdProp) : null),
    [allSorted, nowPlayingIdProp],
  );
  const canRemoveNowPlaying = nowPlayingSong
    ? isAdmin || nowPlayingSong.added_by === userId
    : false;
  const queueSongs = useMemo(
    () => (nowPlayingSong ? allSorted.filter((s) => s.id !== nowPlayingIdProp) : allSorted),
    [allSorted, nowPlayingSong, nowPlayingIdProp],
  );

  const filteredQueueSongs = useMemo(() => {
    if (viewFilter === "all") return queueSongs;
    if (viewFilter === "queued") return queueSongs.filter((s) => !s.played);
    if (viewFilter === "mine") return queueSongs.filter((s) => s.added_by === userId);
    return queueSongs.filter((s) => s.played);
  }, [queueSongs, viewFilter, userId]);

  const handleReplayConfirm = useCallback((): void => {
    if (!replayCandidate) return;
    requestAutoStartAudio();
    play(replayCandidate.id, { forceReplay: true });
    setReplayCandidate(null);
  }, [replayCandidate, play]);

  const handleSwitchConfirm = useCallback((): void => {
    if (!switchCandidate) return;
    requestAutoStartAudio();
    play(switchCandidate.id, { forceOutsideSchedule: true });
    setSwitchCandidate(null);
  }, [switchCandidate, play]);

  const handleResetConfirm = useCallback((): void => {
    setShowResetConfirm(false);
    reorderQueue({ data: { song_ids: [] } }).catch(() => {
      queryClient.invalidateQueries({ queryKey: ["playlist-today"] });
    });
  }, [queryClient]);

  if (!data) return null;

  return (
    <div
      data-demo-target="playlist-queue"
      className="flex flex-col gap-2 rounded-xl bg-surface p-5 overflow-hidden shadow-xs"
    >
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="font-jakarta text-sm font-bold text-text-primary">Playlist Queue</span>
          {/* View filter dropdown */}
          <div className="relative" ref={filterDropdownRef}>
            <button
              type="button"
              onClick={() => setFilterDropdownOpen((prev) => !prev)}
              className={`flex items-center gap-1.5 rounded-full border ${filterConfig[viewFilter].borderColor} ${filterConfig[viewFilter].bgColor} px-2.5 py-0.5 text-xs-plus font-semibold ${filterConfig[viewFilter].textColor} transition-colors hover:brightness-110`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${filterConfig[viewFilter].dotColor}`} />
              {filterConfig[viewFilter].label}
              <ChevronDown
                size={10}
                className={`transition-transform ${filterDropdownOpen ? "rotate-180" : ""}`}
              />
            </button>
            {filterDropdownOpen && (
              <div className="absolute left-0 top-full z-20 mt-1 flex min-w-[120px] flex-col overflow-hidden rounded-lg border border-border bg-surface-elevated shadow-lg">
                {(Object.keys(filterConfig) as QueueViewFilter[]).map((key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      setViewFilter(key);
                      setFilterDropdownOpen(false);
                    }}
                    className={`flex items-center gap-2 px-3 py-2 text-xs-plus font-semibold transition-colors hover:bg-surface-hover ${viewFilter === key ? filterConfig[key].textColor : "text-text-secondary"}`}
                  >
                    <span className={`h-2 w-2 rounded-full ${filterConfig[key].dotColor}`} />
                    {filterConfig[key].label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2">
          {data?.is_custom_order ? (
            <button
              type="button"
              onClick={() => setShowResetConfirm(true)}
              className="flex cursor-pointer items-center gap-1.5 rounded-md bg-sky-accent px-2.5 py-1 transition-opacity hover:opacity-90"
              title="Click to reset to vote order"
            >
              <ArrowUpDown size={12} className="text-page-bg" />
              <span className="text-xs-plus font-semibold text-page-bg">Custom Order</span>
            </button>
          ) : (
            <div className="flex cursor-default items-center gap-1.5 rounded-full border border-green-accent/40 px-2.5 py-1 text-green-accent">
              <ThumbsUp size={12} />
              <span className="text-xs-plus font-semibold tabular-nums">
                {totalVotes} {totalVotes === 1 ? "vote" : "votes"}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Banners */}
      <MutationErrorBanner message={mutationError} onDismiss={clearMutationError} />

      {data.is_fallback && <FallbackBanner fallbackDate={data.fallback_date} />}

      {/* Table head */}
      {allSorted.length > 0 && (
        <>
          <div className="flex w-full items-center gap-2.5 px-3 py-1.5">
            <span className="w-6 shrink-0 text-xs-tight font-semibold uppercase tracking-wider text-text-muted">
              #
            </span>
            <span className="w-9 shrink-0" />
            <span className="flex-1 text-xs-tight font-semibold uppercase tracking-wider text-text-muted">
              Title
            </span>
            <span className="hidden w-20 shrink-0 text-xs-tight font-semibold uppercase tracking-wider text-text-muted sm:block">
              Added By
            </span>
            <span className="hidden w-15 shrink-0 text-xs-tight font-semibold uppercase tracking-wider text-text-muted sm:block">
              Duration
            </span>
            <span className="w-24 shrink-0 text-right text-xs-tight font-semibold uppercase tracking-wider text-text-muted">
              Votes
            </span>
          </div>
          <div className="h-px w-full bg-border" />
        </>
      )}

      {/* Songs list with animation */}
      {allSorted.length === 0 ? (
        <div className="flex flex-col items-center gap-4 py-12">
          <div className="relative">
            <DancingCupDoodle className="h-28 w-24 text-accent-primary/70" />
            <div className="absolute -right-4 -top-2">
              <VinylDoodle className="h-14 w-14 text-accent-secondary/50" />
            </div>
          </div>
          <p className="text-text-muted font-medium">No songs in the queue yet</p>
          <p className="text-sm text-text-secondary">Time to add some tunes!</p>
        </div>
      ) : (
        <div className="flex flex-col gap-0.5 overflow-visible">
          <AnimatePresence initial={false} mode="popLayout">
            {/* Pinned now-playing row */}
            {nowPlayingSong && (
              <motion.div
                key={nowPlayingSong.id}
                layoutId={String(nowPlayingSong.id)}
                layout
                transition={{ duration: 0.3, ease: "easeInOut" }}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
              >
                <PlaylistQueueRow
                  song={nowPlayingSong}
                  rank={0}
                  isOwnSong={nowPlayingSong.added_by === userId}
                  userVoted={nowPlayingSong.user_voted}
                  userDownvoted={nowPlayingSong.user_downvoted}
                  isAdmin={isAdmin}
                  userFlagged={nowPlayingSong.user_flagged}
                  isPlayPending={pendingSongId === nowPlayingSong.id}
                  isVotePending={voteMutation.isPending || downvoteMutation.isPending}
                  isNowPlaying={true}
                  onPlay={isAdmin ? handlePlaySong : undefined}
                  onVote={handleVote}
                  onDownvote={handleDownvote}
                  isMuteScheduled={mutedYoutubeIds.includes(nowPlayingSong.youtube_id)}
                  onToggleMuteSchedule={handleToggleMuteSchedule}
                  onFlag={handleFlag}
                  onUnflag={handleUnflag}
                  onRemove={canRemoveNowPlaying && !data.is_fallback ? handleRemove : undefined}
                  onRequestRemove={!data.is_fallback ? handleRequestRemove : undefined}
                  onBlock={isAdmin ? handleBlockStable : undefined}
                  playlists={userPlaylists}
                  onSaveToPlaylist={handleSaveToPlaylist}
                  onCreatePlaylistAndSave={handleCreatePlaylistAndSave}
                  isCreatingPlaylist={createAndSaveToPlaylistMutation.isPending}
                  reactions={nowPlayingSong.reactions}
                  currentUserId={userId ?? null}
                  onToggleReaction={handleToggleReaction}
                  isReactionPending={reactionMutation.isPending}
                />
              </motion.div>
            )}
          </AnimatePresence>

          {/* Divider between now-playing and queue */}
          {nowPlayingSong && filteredQueueSongs.length > 0 && (
            <div className="mx-3 my-1 h-px bg-border" />
          )}

          {/* Numbered queue */}
          <AnimatePresence initial={false}>
            {filteredQueueSongs.map((song, index) => (
              <motion.div
                key={song.id}
                layoutId={String(song.id)}
                layout
                transition={{ duration: 0.3, ease: "easeInOut" }}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
              >
                <PlaylistQueueRow
                  song={song}
                  rank={index + 1}
                  isOwnSong={song.added_by === userId}
                  userVoted={song.user_voted}
                  userDownvoted={song.user_downvoted}
                  isAdmin={isAdmin}
                  userFlagged={song.user_flagged}
                  isPlayPending={pendingSongId === song.id}
                  isVotePending={voteMutation.isPending || downvoteMutation.isPending}
                  isNowPlaying={false}
                  isReorderMode={false}
                  onPlay={isAdmin ? handlePlaySong : undefined}
                  onVote={handleVote}
                  onDownvote={handleDownvote}
                  isMuteScheduled={mutedYoutubeIds.includes(song.youtube_id)}
                  onToggleMuteSchedule={handleToggleMuteSchedule}
                  onFlag={handleFlag}
                  onUnflag={handleUnflag}
                  onRemove={
                    !data.is_fallback && (isAdmin || song.added_by === userId)
                      ? handleRemove
                      : undefined
                  }
                  onRequestRemove={!data.is_fallback ? handleRequestRemove : undefined}
                  onBlock={isAdmin ? handleBlockStable : undefined}
                  playlists={userPlaylists}
                  onSaveToPlaylist={handleSaveToPlaylist}
                  onCreatePlaylistAndSave={handleCreatePlaylistAndSave}
                  isCreatingPlaylist={createAndSaveToPlaylistMutation.isPending}
                  reactions={song.reactions}
                  currentUserId={userId ?? null}
                  onToggleReaction={handleToggleReaction}
                  isReactionPending={reactionMutation.isPending}
                />
              </motion.div>
            ))}
          </AnimatePresence>
          {filteredQueueSongs.length === 0 && viewFilter !== "all" && (
            <div className="flex flex-col items-center gap-3 py-8">
              <EmptyBoxDoodle className="h-20 w-20 text-accent-secondary/60" />
              <p className="text-center text-sm text-text-muted">
                {viewFilter === "mine"
                  ? "You haven't added any songs today."
                  : `No ${viewFilter === "queued" ? "queued" : "played"} songs to display.`}
              </p>
            </div>
          )}
        </div>
      )}

      {replayCandidate && (
        <ReplayConfirmModal
          songTitle={replayCandidate.title}
          onConfirm={handleReplayConfirm}
          onCancel={() => setReplayCandidate(null)}
        />
      )}

      {switchCandidate && (
        <SwitchSongConfirmModal
          songTitle={switchCandidate.title}
          onConfirm={handleSwitchConfirm}
          onCancel={() => setSwitchCandidate(null)}
        />
      )}

      {outsideSchedulePendingSongId !== null && (
        <SwitchSongConfirmModal
          songTitle="Outside schedule"
          message="Currently outside the configured playback window. Start playback anyway?"
          confirmLabel="Start anyway"
          onConfirm={confirmOutsideSchedule}
          onCancel={cancelOutsideSchedule}
        />
      )}

      {removeCandidate && (
        <DangerConfirmModal
          label="Remove song"
          title="Remove this song from queue?"
          description={`"${removeCandidate.title}" will be removed for everyone.`}
          confirmLabel="Remove Song"
          onCancel={() => setRemoveCandidate(null)}
          onConfirm={handleConfirmRemove}
        />
      )}

      {showResetConfirm && (
        <ModalOverlay onClose={() => setShowResetConfirm(false)} label="Reset to vote order">
          <div className="flex flex-col gap-5 rounded-xl bg-surface-elevated p-6">
            <div className="flex flex-col gap-1.5">
              <span className="text-base font-semibold text-text-primary">
                Reset to vote order?
              </span>
              <span className="text-sm-plus text-text-secondary">
                This will clear the custom order and sort songs by votes again.
              </span>
            </div>
            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowResetConfirm(false)}
                className="cursor-pointer rounded-lg bg-surface-elevated px-4 py-2 text-sm text-text-primary transition-colors duration-200 hover:bg-surface-hover"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleResetConfirm}
                className="cursor-pointer rounded-lg bg-green-accent px-4 py-2 text-sm font-semibold text-page-bg transition-all duration-200 hover:brightness-110"
              >
                Reset Order
              </button>
            </div>
          </div>
        </ModalOverlay>
      )}
    </div>
  );
}
