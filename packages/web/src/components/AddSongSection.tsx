import type {
  AppSettings,
  PlaylistImportResult,
  SongPreview,
  TodayCount,
  YouTubeSearchResult,
} from "@music-player/shared";
import { DAILY_SONG_LIMIT, PREVIEW_DEBOUNCE_MS } from "@music-player/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, Plus } from "lucide-react";
import type { ReactNode } from "react";
import { useContext, useEffect, useRef, useState } from "react";
import { fetchSettings, importPlaylist } from "../lib/admin.js";
import { addSong, getTodayCount, previewSong, searchSongs } from "../lib/songs.js";
import {
  extractYouTubePlaylistId,
  extractYoutubeId,
  formatDuration,
  normalizeYoutubeUrl,
} from "../lib/youtube-utils.js";
import { OfflineContext } from "../routes/_app.js";
import { CoffeeBeanDoodle, EqualizerDoodle, ThumbsUpDoodle } from "./doodles/index.js";

interface AddSongSectionProps {
  initialTodayCount?: TodayCount;
  isAdmin?: boolean;
}

export function AddSongSection({
  initialTodayCount,
  isAdmin = false,
}: AddSongSectionProps): ReactNode {
  const isOffline = useContext(OfflineContext);
  const queryClient = useQueryClient();

  const [url, setUrl] = useState("");
  const [debouncedUrl, setDebouncedUrl] = useState("");
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [importResultMessage, setImportResultMessage] = useState<string | null>(null);
  const [showSuccess, setShowSuccess] = useState(false);
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [activeResultIndex, setActiveResultIndex] = useState(0);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchBoxRef = useRef<HTMLDivElement | null>(null);

  const trimmedInput = url.trim();
  const isYoutubeUrl = extractYoutubeId(trimmedInput) !== null;
  const isPlaylistUrl = extractYouTubePlaylistId(trimmedInput) !== null;
  const canImportPlaylist = isAdmin && isPlaylistUrl;
  const isHttpUrl = /^https?:\/\//i.test(trimmedInput);
  const isSearchMode = trimmedInput.length >= 2 && !isYoutubeUrl && !isHttpUrl;
  const nonYouTubeUrlError =
    trimmedInput.length > 0 && isHttpUrl && !isYoutubeUrl && !canImportPlaylist
      ? "Please paste a valid YouTube URL"
      : null;

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      setDebouncedUrl(url);
    }, PREVIEW_DEBOUNCE_MS);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [url]);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent): void {
      if (!searchBoxRef.current) return;
      if (!searchBoxRef.current.contains(event.target as Node)) {
        setIsDropdownOpen(false);
      }
    }

    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  const { data: todayCount } = useQuery<TodayCount>({
    queryKey: ["songs", "today-count"],
    queryFn: () => getTodayCount(),
    initialData: initialTodayCount,
    staleTime: 30_000,
  });

  const { data: appSettings } = useQuery<AppSettings>({
    queryKey: ["admin", "settings"],
    queryFn: () => fetchSettings(),
    staleTime: 60_000,
  });

  const {
    data: preview,
    error: previewError,
    isFetching: isPreviewing,
  } = useQuery<SongPreview>({
    queryKey: ["songs", "preview", debouncedUrl],
    queryFn: () => previewSong({ data: { youtube_url: debouncedUrl } }),
    enabled: debouncedUrl.length > 0 && extractYoutubeId(debouncedUrl) !== null,
    retry: false,
    staleTime: 60_000,
  });

  const {
    data: searchResults = [],
    error: searchError,
    isFetching: isSearching,
  } = useQuery<YouTubeSearchResult[]>({
    queryKey: ["songs", "search", debouncedUrl],
    queryFn: () => searchSongs({ data: { query: debouncedUrl } }),
    enabled: debouncedUrl.trim().length >= 2 && !/^https?:\/\//i.test(debouncedUrl),
    retry: false,
    staleTime: 30_000,
  });

  useEffect(() => {
    if (!isSearchMode) {
      setIsDropdownOpen(false);
      return;
    }

    setIsDropdownOpen(searchResults.length > 0 || isSearching);
    setActiveResultIndex(0);
  }, [isSearchMode, searchResults, isSearching]);

  const addMutation = useMutation({
    mutationFn: () => addSong({ data: { youtube_url: url } }),
    onSuccess: () => {
      setUrl("");
      setDebouncedUrl("");
      setSubmitError(null);
      setImportResultMessage(null);
      setShowSuccess(true);
      // Auto-hide success after 3 seconds
      setTimeout(() => setShowSuccess(false), 3000);
      queryClient.invalidateQueries({ queryKey: ["songs", "today-count"] });
      queryClient.invalidateQueries({ queryKey: ["playlist-today"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-stats"] });
    },
    onError: (error: Error) => {
      setSubmitError(error.message);
    },
  });

  const importMutation = useMutation({
    mutationFn: () => importPlaylist({ data: { playlist_url: url } }),
    onSuccess: (result: PlaylistImportResult) => {
      setUrl("");
      setDebouncedUrl("");
      setSubmitError(null);
      setImportResultMessage(
        `Imported ${result.imported_count} songs (${result.skipped_unavailable_count} unavailable, ${result.skipped_existing_count} already in queue, ${result.skipped_failed_count} failed).`,
      );
      queryClient.invalidateQueries({ queryKey: ["songs", "today-count"] });
      queryClient.invalidateQueries({ queryKey: ["playlist-today"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-stats"] });
    },
    onError: (error: Error) => {
      setImportResultMessage(null);
      setSubmitError(error.message);
    },
  });

  const currentLimit = todayCount?.limit ?? DAILY_SONG_LIMIT;
  const isAtLimit = currentLimit > 0 && (todayCount?.count ?? 0) >= currentLimit;
  const maxDuration = appSettings?.max_song_duration ?? 0;
  const previewDuration = preview?.duration_seconds ?? null;
  const isTooLong = maxDuration > 0 && previewDuration !== null && previewDuration > maxDuration;
  const isActionPending = addMutation.isPending || importMutation.isPending;
  const isAddDisabled = canImportPlaylist
    ? !url || isActionPending || isOffline
    : !url || !preview || isAtLimit || isTooLong || isActionPending || isOffline;
  const combinedError =
    submitError ??
    nonYouTubeUrlError ??
    (isSearchMode
      ? searchError instanceof Error
        ? searchError.message
        : null
      : previewError instanceof Error
        ? previewError.message
        : null);

  function selectResult(result: YouTubeSearchResult): void {
    setUrl(result.youtube_url);
    setDebouncedUrl(result.youtube_url);
    setSubmitError(null);
    setIsDropdownOpen(false);
  }

  function onInputKeyDown(event: React.KeyboardEvent<HTMLInputElement>): void {
    if (!isSearchMode || searchResults.length === 0) {
      if (event.key === "Escape") setIsDropdownOpen(false);
      return;
    }

    if (event.key === "ArrowDown") {
      event.preventDefault();
      setIsDropdownOpen(true);
      setActiveResultIndex((index) => (index + 1) % searchResults.length);
      return;
    }

    if (event.key === "ArrowUp") {
      event.preventDefault();
      setIsDropdownOpen(true);
      setActiveResultIndex((index) => (index - 1 + searchResults.length) % searchResults.length);
      return;
    }

    if (event.key === "Enter") {
      event.preventDefault();
      selectResult(searchResults[activeResultIndex] ?? searchResults[0]);
      return;
    }

    if (event.key === "Escape") {
      event.preventDefault();
      setIsDropdownOpen(false);
    }
  }

  return (
    <div
      data-demo-target="add-song-section"
      className="flex flex-col gap-3.5 rounded-xl bg-surface p-5 shadow-xs"
    >
      <span className="font-jakarta text-base font-bold text-text-primary">Add a Song</span>

      {/* Input row */}
      <div data-demo-target="youtube-url-input" className="flex items-center gap-2.5">
        <div ref={searchBoxRef} className="relative flex-1">
          <div className="flex items-center gap-2.5 rounded-lg bg-surface-elevated px-3.5 py-2.5">
            <Link size={14} className="shrink-0 text-text-muted" />
            <input
              id="youtube-url"
              type="text"
              value={url}
              onChange={(e) => {
                const raw = e.target.value;
                const normalized = normalizeYoutubeUrl(raw);
                setUrl(normalized ?? raw);
                setSubmitError(null);
                setImportResultMessage(null);
              }}
              onKeyDown={onInputKeyDown}
              onFocus={() => {
                if (isSearchMode) setIsDropdownOpen(searchResults.length > 0 || isSearching);
              }}
              placeholder="Paste YouTube link or search songs"
              disabled={isAtLimit}
              className="w-full bg-transparent text-sm-plus text-text-primary placeholder:text-text-muted focus:outline-none disabled:text-text-muted"
              autoComplete="off"
              role="combobox"
              aria-expanded={isSearchMode && isDropdownOpen}
              aria-controls="song-search-listbox"
              aria-haspopup="listbox"
              aria-autocomplete="list"
            />
          </div>

          {isSearchMode && isDropdownOpen && (
            <div
              id="song-search-listbox"
              role="listbox"
              aria-label="Search results"
              className="absolute left-0 right-0 top-[calc(100%+6px)] z-20 max-h-72 overflow-y-auto rounded-lg border border-white/10 bg-surface-elevated shadow-xl"
            >
              {isSearching ? (
                <div
                  aria-live="polite"
                  className="flex items-center justify-center gap-2 px-3 py-3"
                >
                  <EqualizerDoodle className="h-4 w-4 text-accent-primary animate-bounce-gentle" />
                  <span className="text-xs text-text-secondary">Searching...</span>
                </div>
              ) : searchResults.length > 0 ? (
                <ul>
                  {searchResults.map((result, index) => (
                    <li key={result.youtube_id}>
                      <button
                        type="button"
                        role="option"
                        aria-selected={index === activeResultIndex}
                        onClick={() => selectResult(result)}
                        className={`flex w-full cursor-pointer items-center gap-2.5 border-l-2 px-3 py-2 text-left transition-colors ${
                          index === activeResultIndex
                            ? "border-accent-primary bg-accent-primary/10"
                            : "border-transparent hover:border-accent-primary/40 hover:bg-surface-hover"
                        }`}
                      >
                        <img
                          src={result.thumbnail_url}
                          alt={result.title}
                          className="h-10 w-16 shrink-0 rounded object-cover"
                        />
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-text-primary">
                            {result.title}
                          </p>
                          <div className="flex items-center gap-2">
                            <p className="truncate text-xs-plus text-text-secondary">
                              {result.channel}
                            </p>
                            {typeof result.duration_seconds === "number" && (
                              <span className="shrink-0 rounded bg-white/10 px-1.5 py-0.5 font-mono text-xs-tight text-text-secondary">
                                {formatDuration(result.duration_seconds)}
                              </span>
                            )}
                          </div>
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="px-3 py-2 text-xs text-text-secondary">No results found</p>
              )}
            </div>
          )}
        </div>
        <button
          data-demo-target="add-song-button"
          type="button"
          onClick={() => {
            if (canImportPlaylist) {
              importMutation.mutate();
              return;
            }
            addMutation.mutate();
          }}
          disabled={isAddDisabled}
          title={isOffline ? "Offline — adding songs unavailable" : undefined}
          className="flex cursor-pointer items-center gap-1.5 rounded-lg bg-green-accent px-[18px] py-2.5 text-sm-plus font-semibold text-page-bg transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Plus size={14} />
          {isActionPending ? "Processing..." : canImportPlaylist ? "Import Playlist" : "Add Song"}
        </button>
      </div>

      {/* Success */}
      {showSuccess && (
        <div className="flex flex-col items-center gap-3 py-4">
          <div className="relative">
            <ThumbsUpDoodle className="h-24 w-20 text-accent-primary/80" />
            <div className="absolute -right-2 -top-2 animate-sparkle-1" aria-hidden="true">
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" role="img">
                <title>Sparkle</title>
                <path
                  d="M8 0L8 16M0 8L16 8"
                  stroke="currentColor"
                  strokeWidth="2"
                  className="text-accent-secondary"
                />
              </svg>
            </div>
          </div>
          <p className="font-medium text-text-primary">Song added successfully!</p>
        </div>
      )}

      {/* Errors */}
      {combinedError && <p className="text-sm text-red-accent">{combinedError}</p>}
      {importResultMessage && <p className="text-sm text-green-accent">{importResultMessage}</p>}
      {isAtLimit && (
        <div className="flex items-center gap-2">
          <CoffeeBeanDoodle className="h-5 w-5 text-orange-accent" />
          <p className="text-sm font-medium text-orange-accent">
            Daily limit reached. Come back tomorrow!
          </p>
        </div>
      )}
      {isTooLong && previewDuration !== null && (
        <p className="text-sm font-medium text-red-accent">
          This song is too long ({Math.round(previewDuration / 60)} min) and cannot be added. Limit
          is {Math.round(maxDuration / 60)} min.
        </p>
      )}

      {/* Preview card */}
      {isPreviewing && isYoutubeUrl && (
        <div className="flex animate-pulse items-center gap-3.5 rounded-lg bg-surface-elevated p-3">
          <div className="h-16 w-[100px] shrink-0 rounded-md bg-text-muted/20" />
          <div className="flex flex-col gap-2">
            <div className="h-3 w-40 rounded bg-text-muted/20" />
            <div className="h-2.5 w-28 rounded bg-text-muted/20" />
          </div>
        </div>
      )}
      {preview && !isPreviewing && isYoutubeUrl && (
        <div className="flex items-center gap-3.5 rounded-lg bg-surface-elevated p-3">
          <img
            src={preview.thumbnail_url}
            alt={preview.title}
            className="h-16 w-[100px] shrink-0 rounded-md object-cover"
          />
          <div className="flex min-w-0 flex-col gap-1">
            <p className="truncate text-sm-plus font-semibold text-text-primary">{preview.title}</p>
            <p className="text-xs-plus text-text-secondary">{preview.youtube_id}</p>
          </div>
        </div>
      )}
    </div>
  );
}
