import type { PlaylistResponse, UserPlaylistSong } from "@music-player/shared";
import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useParams } from "@tanstack/react-router";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowLeft,
  Check,
  CheckSquare,
  Disc3,
  ImageIcon,
  ListMusic,
  ListPlus,
  Loader2,
  Plus,
  PlusCircle,
  Square,
  Trash2,
  X,
} from "lucide-react";
import type { FormEvent, ReactNode } from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import { MutationErrorBanner } from "../../components/MutationErrorBanner.js";
import { PageWrapper } from "../../components/PageWrapper.js";
import { RouteErrorFallback } from "../../components/RouteErrorFallback.js";
import {
  addPlaylistSongToQueue,
  addSongToUserPlaylist,
  bulkQueuePlaylistSongs,
  bulkRemoveSongsFromUserPlaylist,
  getUserPlaylistSongs,
  importYouTubePlaylistIntoUserPlaylist,
  listUserPlaylists,
  type PlaylistPreview,
  previewYouTubePlaylist,
  removeSongFromUserPlaylist,
  setUserPlaylistCover,
} from "../../lib/user-playlists.js";
import { PagePending } from "../_app.js";

export const Route = createFileRoute("/_app/playlists_/$playlistId")({
  errorComponent: RouteErrorFallback,
  pendingComponent: PagePending,
  loader: async ({ params }) => {
    const playlistId = Number(params.playlistId);
    return getUserPlaylistSongs({ data: { playlist_id: playlistId } });
  },
  component: PlaylistDetailPage,
});

function PlaylistDetailPage(): ReactNode {
  const { playlistId } = useParams({ from: "/_app/playlists_/$playlistId" });
  const { user } = Route.useRouteContext();
  const isAdmin = user?.is_admin ?? false;
  const numericId = Number(playlistId);
  const queryClient = useQueryClient();

  const playlistsKey = ["user-playlists"];
  const songsKey = ["user-playlist-songs", numericId];

  const { data: playlists } = useSuspenseQuery({
    queryKey: playlistsKey,
    queryFn: () => listUserPlaylists(),
  });

  const { data: songs } = useSuspenseQuery({
    queryKey: songsKey,
    queryFn: () => getUserPlaylistSongs({ data: { playlist_id: numericId } }),
  });

  const playlist = playlists.find((p) => p.id === numericId);

  // Read today's queue from cache to know which songs are already queued
  const todayQueue = queryClient.getQueryData<PlaylistResponse>(["playlist-today"]);
  const queuedYoutubeIds = useMemo(() => {
    const ids = new Set<string>();
    for (const s of todayQueue?.songs ?? []) {
      ids.add(s.youtube_id);
    }
    return ids;
  }, [todayQueue]);

  const [addUrl, setAddUrl] = useState("");
  const [queueSuccessId, setQueueSuccessId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [selectMode, setSelectMode] = useState(false);
  const [debouncedUrl, setDebouncedUrl] = useState("");
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  function toErrorMessage(err: unknown): string {
    return err instanceof Error ? err.message : String(err);
  }

  // Detect if the URL contains a YouTube playlist `list=` param
  const isPlaylistUrl = useMemo(() => {
    const trimmed = addUrl.trim();
    return trimmed.includes("list=");
  }, [addUrl]);

  // Debounce the playlist URL for preview fetching (500ms)
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (!isPlaylistUrl || !addUrl.trim()) {
      setDebouncedUrl("");
      return;
    }
    debounceRef.current = setTimeout(() => {
      setDebouncedUrl(addUrl.trim());
    }, 500);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [addUrl, isPlaylistUrl]);

  // Fetch playlist preview when a playlist URL is detected
  const { data: playlistPreview, isFetching: isPreviewLoading } = useQuery<PlaylistPreview>({
    queryKey: ["playlist-preview", debouncedUrl],
    queryFn: () => previewYouTubePlaylist({ data: { playlist_url: debouncedUrl } }),
    enabled: Boolean(debouncedUrl),
    staleTime: 60_000,
    retry: false,
  });

  const addSongMutation = useMutation({
    mutationFn: (url: string) =>
      addSongToUserPlaylist({ data: { playlist_id: numericId, youtube_url: url } }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: songsKey });
      void queryClient.invalidateQueries({ queryKey: playlistsKey });
      setAddUrl("");
    },
    onError: (err) => setErrorMessage(toErrorMessage(err)),
  });

  const removeSongMutation = useMutation({
    mutationFn: (youtubeId: string) =>
      removeSongFromUserPlaylist({ data: { playlist_id: numericId, youtube_id: youtubeId } }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: songsKey });
      void queryClient.invalidateQueries({ queryKey: playlistsKey });
    },
    onError: (err) => setErrorMessage(toErrorMessage(err)),
  });

  const bulkRemoveMutation = useMutation({
    mutationFn: (youtubeIds: string[]) =>
      bulkRemoveSongsFromUserPlaylist({
        data: { playlist_id: numericId, youtube_ids: youtubeIds },
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: songsKey });
      void queryClient.invalidateQueries({ queryKey: playlistsKey });
      setSelectedIds(new Set());
      setSelectMode(false);
    },
    onError: (err) => setErrorMessage(toErrorMessage(err)),
  });

  const setCoverMutation = useMutation({
    mutationFn: (youtubeId: string) =>
      setUserPlaylistCover({ data: { playlist_id: numericId, youtube_id: youtubeId } }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: playlistsKey });
    },
    onError: (err) => setErrorMessage(toErrorMessage(err)),
  });

  const queueMutation = useMutation({
    mutationFn: (youtubeId: string) =>
      addPlaylistSongToQueue({ data: { playlist_id: numericId, youtube_id: youtubeId } }),
    onSuccess: (_, youtubeId) => {
      setQueueSuccessId(youtubeId);
      void queryClient.invalidateQueries({ queryKey: ["playlist-today"] });
      setTimeout(() => setQueueSuccessId(null), 3000);
    },
    onError: (err) => setErrorMessage(toErrorMessage(err)),
  });

  const [bulkQueueResult, setBulkQueueResult] = useState<{
    queued: number;
    skipped: number;
  } | null>(null);

  const bulkQueueMutation = useMutation({
    mutationFn: (youtubeIds: string[]) =>
      bulkQueuePlaylistSongs({
        data: { playlist_id: numericId, youtube_ids: youtubeIds },
      }),
    onSuccess: (result) => {
      void queryClient.invalidateQueries({ queryKey: ["playlist-today"] });
      setBulkQueueResult({ queued: result.queued_count, skipped: result.skipped_count });
      setSelectedIds(new Set());
      setSelectMode(false);
      setTimeout(() => setBulkQueueResult(null), 5000);
    },
    onError: (err) => setErrorMessage(toErrorMessage(err)),
  });

  function handleBulkQueue(youtubeIds: string[]): void {
    if (youtubeIds.length === 0) return;
    bulkQueueMutation.mutate(youtubeIds);
  }

  const importMutation = useMutation({
    mutationFn: (url: string) =>
      importYouTubePlaylistIntoUserPlaylist({
        data: { playlist_id: numericId, playlist_url: url },
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: songsKey });
      void queryClient.invalidateQueries({ queryKey: playlistsKey });
      setAddUrl("");
    },
    onError: (err) => setErrorMessage(toErrorMessage(err)),
  });

  function handleAddOrImport(e: FormEvent): void {
    e.preventDefault();
    if (!addUrl.trim()) return;
    if (isPlaylistUrl) {
      importMutation.mutate(addUrl.trim());
    } else {
      addSongMutation.mutate(addUrl.trim());
    }
  }

  function toggleSelect(youtubeId: string): void {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(youtubeId)) {
        next.delete(youtubeId);
      } else {
        next.add(youtubeId);
      }
      return next;
    });
  }

  function toggleSelectAll(): void {
    if (selectedIds.size === songs.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(songs.map((s) => s.youtube_id)));
    }
  }

  function handleBulkRemove(): void {
    if (selectedIds.size === 0) return;
    bulkRemoveMutation.mutate([...selectedIds]);
  }

  function exitSelectMode(): void {
    setSelectMode(false);
    setSelectedIds(new Set());
  }

  if (!playlist) {
    return (
      <PageWrapper title="Playlist not found">
        <div className="flex flex-col items-center gap-4 py-20 text-text-muted">
          <p>Playlist not found.</p>
          <Link to="/playlists" className="text-accent-primary hover:underline text-sm">
            Back to playlists
          </Link>
        </div>
      </PageWrapper>
    );
  }

  return (
    <PageWrapper title={playlist.name}>
      <div className="flex items-center gap-3 mb-6">
        <Link
          to="/playlists"
          className="flex h-8 w-8 items-center justify-center rounded-lg text-text-muted hover:text-text-primary hover:bg-surface-hover transition-colors"
        >
          <ArrowLeft size={18} />
        </Link>
        <div className="flex-1">
          <h1 className="text-2xl font-semibold text-text-primary">{playlist.name}</h1>
          <p className="text-xs text-text-muted mt-0.5">{songs.length} songs</p>
        </div>
        {isAdmin && songs.length > 0 && (
          <button
            type="button"
            onClick={() => handleBulkQueue(songs.map((s) => s.youtube_id))}
            disabled={bulkQueueMutation.isPending}
            className="flex items-center gap-1.5 rounded-lg bg-accent-primary px-3 py-2 text-xs font-medium text-white hover:bg-accent-primary/90 disabled:opacity-50 transition-colors"
          >
            {bulkQueueMutation.isPending ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <ListPlus size={14} />
            )}
            Queue all
          </button>
        )}
      </div>

      <MutationErrorBanner message={errorMessage} onDismiss={() => setErrorMessage(null)} />

      {bulkQueueResult && (
        <div className="mb-4 rounded-lg bg-green-500/10 border border-green-500/20 px-4 py-3 text-sm text-green-400">
          Queued {bulkQueueResult.queued} songs.
          {bulkQueueResult.skipped > 0 && ` ${bulkQueueResult.skipped} skipped.`}
        </div>
      )}

      <form onSubmit={handleAddOrImport} className="flex gap-2 mb-4">
        <input
          type="text"
          value={addUrl}
          onChange={(e) => setAddUrl(e.target.value)}
          placeholder="Paste a YouTube video or playlist URL"
          className="flex-1 rounded-lg border border-border bg-surface-elevated px-3 py-2 text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-accent-primary"
        />
        <button
          type="submit"
          disabled={!addUrl.trim() || addSongMutation.isPending || importMutation.isPending}
          className={`flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-medium disabled:opacity-50 ${
            isPlaylistUrl
              ? "border border-border text-text-secondary hover:bg-surface-hover"
              : "bg-accent-primary text-white"
          }`}
        >
          {addSongMutation.isPending || importMutation.isPending ? (
            <Loader2 size={14} className="animate-spin" />
          ) : (
            <Plus size={14} />
          )}
          {isPlaylistUrl ? "Import Playlist" : "Add Song"}
        </button>
      </form>

      {isPlaylistUrl && addUrl.trim() && (
        <div className="-mt-2 mb-4">
          {isPreviewLoading && (
            <div className="flex items-center gap-2 text-xs text-text-muted">
              <Loader2 size={12} className="animate-spin" />
              Loading playlist info...
            </div>
          )}
          {playlistPreview && !isPreviewLoading && (
            <div className="flex items-center gap-3 rounded-lg border border-border bg-surface-elevated px-3 py-2.5">
              {playlistPreview.first_video && (
                <img
                  src={`https://img.youtube.com/vi/${playlistPreview.first_video.youtube_id}/default.jpg`}
                  alt={playlistPreview.first_video.title}
                  className="h-10 w-16 shrink-0 rounded object-cover"
                />
              )}
              <div className="flex-1 min-w-0">
                {playlistPreview.first_video && (
                  <p className="truncate text-sm text-text-primary">
                    {playlistPreview.first_video.title}
                  </p>
                )}
                <p className="text-xs text-text-muted">
                  {playlistPreview.available_count} videos to import
                  {playlistPreview.unavailable_count > 0 &&
                    ` (${playlistPreview.unavailable_count} unavailable skipped)`}
                </p>
              </div>
            </div>
          )}
          {!playlistPreview && !isPreviewLoading && (
            <p className="text-xs text-text-muted">
              Detected a YouTube playlist URL — all available videos will be imported.
            </p>
          )}
        </div>
      )}

      {importMutation.isSuccess && importMutation.data && (
        <div className="mb-4 rounded-lg bg-green-500/10 border border-green-500/20 px-4 py-3 text-sm text-green-400">
          Imported {importMutation.data.imported_count} songs.
          {importMutation.data.skipped_duplicate_count > 0 &&
            ` ${importMutation.data.skipped_duplicate_count} duplicates skipped.`}
          {importMutation.data.skipped_unavailable_count > 0 &&
            ` ${importMutation.data.skipped_unavailable_count} unavailable.`}
        </div>
      )}

      {songs.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 text-text-muted gap-3">
          <ListMusic size={36} className="opacity-30" />
          <p className="text-sm">No songs yet. Paste a YouTube URL above to add one.</p>
        </div>
      ) : (
        <>
          {/* Bulk select toolbar */}
          <div className="flex items-center gap-2 mb-2">
            {!selectMode ? (
              <button
                type="button"
                onClick={() => setSelectMode(true)}
                className="flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs text-text-secondary hover:bg-surface-hover transition-colors"
              >
                <CheckSquare size={13} />
                Select
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={toggleSelectAll}
                  className="flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs text-text-secondary hover:bg-surface-hover transition-colors"
                >
                  {selectedIds.size === songs.length ? (
                    <CheckSquare size={13} />
                  ) : (
                    <Square size={13} />
                  )}
                  {selectedIds.size === songs.length ? "Deselect all" : "Select all"}
                </button>
                {selectedIds.size > 0 && (
                  <button
                    type="button"
                    onClick={handleBulkRemove}
                    disabled={bulkRemoveMutation.isPending}
                    className="flex items-center gap-1.5 rounded-lg bg-red-500/10 border border-red-500/20 px-3 py-1.5 text-xs font-medium text-red-400 hover:bg-red-500/20 disabled:opacity-50 transition-colors"
                  >
                    {bulkRemoveMutation.isPending ? (
                      <Loader2 size={13} className="animate-spin" />
                    ) : (
                      <Trash2 size={13} />
                    )}
                    Remove {selectedIds.size} selected
                  </button>
                )}
                {selectedIds.size > 0 && isAdmin && (
                  <button
                    type="button"
                    onClick={() => handleBulkQueue([...selectedIds])}
                    disabled={bulkQueueMutation.isPending}
                    className="flex items-center gap-1.5 rounded-lg bg-accent-primary/10 border border-accent-primary/20 px-3 py-1.5 text-xs font-medium text-accent-primary hover:bg-accent-primary/20 disabled:opacity-50 transition-colors"
                  >
                    {bulkQueueMutation.isPending ? (
                      <Loader2 size={13} className="animate-spin" />
                    ) : (
                      <ListPlus size={13} />
                    )}
                    Queue {selectedIds.size} selected
                  </button>
                )}
                <button
                  type="button"
                  onClick={exitSelectMode}
                  className="flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs text-text-muted hover:text-text-primary transition-colors"
                >
                  <X size={13} />
                  Cancel
                </button>
              </>
            )}
          </div>

          <ul className="flex flex-col gap-1">
            {songs.map((song) => (
              <PlaylistSongRow
                key={song.youtube_id}
                song={song}
                isCover={playlist.cover_song_youtube_id === song.youtube_id}
                isInQueue={queuedYoutubeIds.has(song.youtube_id)}
                isQueueSuccess={queueSuccessId === song.youtube_id}
                isQueuingThisSong={
                  queueMutation.isPending && queueMutation.variables === song.youtube_id
                }
                selectMode={selectMode}
                isSelected={selectedIds.has(song.youtube_id)}
                onToggleSelect={() => toggleSelect(song.youtube_id)}
                onQueue={() => queueMutation.mutate(song.youtube_id)}
                onRemove={() => removeSongMutation.mutate(song.youtube_id)}
                onSetCover={() => setCoverMutation.mutate(song.youtube_id)}
              />
            ))}
          </ul>
        </>
      )}
    </PageWrapper>
  );
}

interface PlaylistSongRowProps {
  song: UserPlaylistSong;
  isCover: boolean;
  isInQueue: boolean;
  isQueueSuccess: boolean;
  isQueuingThisSong: boolean;
  selectMode: boolean;
  isSelected: boolean;
  onToggleSelect: () => void;
  onQueue: () => void;
  onRemove: () => void;
  onSetCover: () => void;
}

function PlaylistSongRow({
  song,
  isCover,
  isInQueue,
  isQueueSuccess,
  isQueuingThisSong,
  selectMode,
  isSelected,
  onToggleSelect,
  onQueue,
  onRemove,
  onSetCover,
}: PlaylistSongRowProps): ReactNode {
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: click-to-select row, checkbox button handles keyboard
    <li
      className={`flex items-center gap-3 rounded-lg px-3 py-2 hover:bg-surface-hover group ${selectMode ? "cursor-pointer" : ""} ${isSelected ? "bg-accent-primary/5 border border-accent-primary/20" : ""}`}
      onClick={selectMode ? onToggleSelect : undefined}
    >
      {selectMode && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleSelect();
          }}
          className="shrink-0 text-text-muted hover:text-text-primary"
        >
          {isSelected ? (
            <CheckSquare size={18} className="text-accent-primary" />
          ) : (
            <Square size={18} />
          )}
        </button>
      )}
      <div className="relative h-10 w-16 shrink-0 rounded overflow-hidden bg-surface-elevated">
        {song.thumbnail_url ? (
          <img src={song.thumbnail_url} alt={song.title} className="h-full w-full object-cover" />
        ) : (
          <div className="flex h-full w-full items-center justify-center">
            <ListMusic size={16} className="text-text-muted opacity-40" />
          </div>
        )}
      </div>
      <div className="flex-1 min-w-0">
        {selectMode ? (
          <span className="truncate text-sm text-text-primary block">{song.title}</span>
        ) : (
          <a
            href={song.youtube_url}
            target="_blank"
            rel="noreferrer"
            className="truncate text-sm text-text-primary hover:text-accent-primary transition-colors block"
          >
            {song.title}
          </a>
        )}
        {isCover && <span className="text-xs text-accent-primary">Cover image</span>}
      </div>
      {!selectMode && (
        <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
          <button
            type="button"
            onClick={onSetCover}
            title="Use as playlist cover"
            className="flex h-7 w-7 items-center justify-center rounded text-text-muted hover:text-text-primary"
          >
            <ImageIcon size={14} />
          </button>
          <button
            type="button"
            onClick={onQueue}
            disabled={isQueuingThisSong || isQueueSuccess || (isInQueue && !isQueueSuccess)}
            title={isInQueue ? "Already in today's queue" : "Add to today's queue"}
            className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs transition-all ${
              isQueueSuccess
                ? "border border-green-accent/40 bg-green-accent/10 text-green-accent"
                : isInQueue
                  ? "border border-accent-primary/30 bg-accent-primary/5 text-accent-primary opacity-70 cursor-default"
                  : "border border-border text-text-secondary hover:bg-surface-elevated"
            }`}
          >
            <AnimatePresence mode="wait">
              {isQueuingThisSong ? (
                <motion.span
                  key="loading"
                  initial={{ opacity: 0, scale: 0.5 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.5 }}
                  transition={{ duration: 0.15 }}
                  className="flex items-center gap-1"
                >
                  <Loader2 size={12} className="animate-spin" />
                  Queue
                </motion.span>
              ) : isQueueSuccess ? (
                <motion.span
                  key="success"
                  initial={{ opacity: 0, scale: 0.5 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.5 }}
                  transition={{ duration: 0.2, ease: "easeOut" }}
                  className="flex items-center gap-1"
                >
                  <motion.span
                    initial={{ pathLength: 0 }}
                    animate={{ pathLength: 1 }}
                    transition={{ duration: 0.3, delay: 0.1 }}
                  >
                    <Check size={12} strokeWidth={3} />
                  </motion.span>
                  Added!
                </motion.span>
              ) : isInQueue ? (
                <span className="flex items-center gap-1">
                  <Disc3 size={12} />
                  In queue
                </span>
              ) : (
                <motion.span
                  key="idle"
                  initial={{ opacity: 0, scale: 0.5 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.5 }}
                  transition={{ duration: 0.15 }}
                  className="flex items-center gap-1"
                >
                  <PlusCircle size={12} />
                  Queue
                </motion.span>
              )}
            </AnimatePresence>
          </button>
          <button
            type="button"
            onClick={onRemove}
            title="Remove from playlist"
            className="flex h-7 w-7 items-center justify-center rounded text-text-muted hover:text-red-400"
          >
            <Trash2 size={14} />
          </button>
        </div>
      )}
    </li>
  );
}
