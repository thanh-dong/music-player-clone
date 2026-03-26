# Combined Dashboard UI Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** Consolidate Dashboard, Playlist, Add Song, and Voting into one screen at `/`; add a persistent `NowPlayingBar` to the app shell visible on all routes; animate queue reordering with Framer Motion.

**Architecture:** Delete `/playlist`, `/add`, `/voting` routes. Refactor `_app/index.tsx` to absorb all functionality. Mount `NowPlayingBar` in `_app.tsx` shell using a new `NowPlayingContext` for shared playback state. Install `framer-motion` for smooth row slide animations.

**Tech Stack:** React 19, TanStack Query, TanStack Router, Tailwind v4, Framer Motion, react-youtube, lucide-react

**Design Reference:** `designs/screen-combined-dashboard.pen`

| Token | Value | Tailwind class |
|---|---|---|
| `page-bg` | `#121212` | `bg-page-bg` |
| `surface` | `#1E1E1E` | `bg-surface` |
| `surface-elevated` | `#282828` | `bg-surface-elevated` |
| `green-accent` | `#1DB954` | `text-green-accent` / `bg-green-accent` |
| `text-primary` | `#FFFFFF` | `text-text-primary` |
| `text-secondary` | `#B3B3B3` | `text-text-secondary` |
| `text-muted` | `#6A6A6A` | `text-text-muted` |
| `orange-accent` | `#FF6B35` | `text-orange-accent` |
| `red-accent` | `#E74C3C` | `text-red-accent` |
| `yellow-accent` | `#F5A623` | `text-yellow-accent` |
| `border` | `#333333` | `border-border` |

---

## Task 1: Install Framer Motion + Create NowPlayingContext

**Files:**
- Modify: `packages/web/package.json`
- Create: `packages/web/src/contexts/NowPlayingContext.tsx`

**Step 1: Install framer-motion**

```bash
cd packages/web && pnpm add framer-motion
```

Expected: `framer-motion` added to `packages/web/package.json` dependencies.

**Step 2: Create NowPlayingContext**

Create `packages/web/src/contexts/NowPlayingContext.tsx`:

```tsx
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
```

**Step 3: Type-check**

```bash
pnpm -r typecheck
```

Expected: No errors.

**Step 4: Commit**

```bash
git add packages/web/package.json packages/web/src/contexts/NowPlayingContext.tsx pnpm-lock.yaml
git commit -m "feat: install framer-motion and add NowPlayingContext"
```

---

## Task 2: Build NowPlayingBar Component

**Files:**
- Create: `packages/web/src/components/NowPlayingBar.tsx`

The bar is fixed at the bottom, 72px tall. It receives the YouTube player as a hidden iframe (audio only). It shows: left section (thumbnail + song info), center section (controls + progress), right section (vote + LIVE dot + volume).

**Step 1: Create NowPlayingBar**

Create `packages/web/src/components/NowPlayingBar.tsx`:

```tsx
import type { NowPlaying } from "@music-player/shared";
import { DEFAULT_VOLUME } from "@music-player/shared";
import {
  ChevronUp,
  SkipBack,
  SkipForward,
  Pause,
  Play,
  Volume2,
} from "lucide-react";
import type { ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import type { YouTubeEvent, YouTubePlayer } from "react-youtube";
import YouTubeImport from "react-youtube";
import { useNowPlaying } from "../contexts/NowPlayingContext.js";

// react-youtube CJS build exports { default: Component } — handle ESM interop
const YouTube =
  typeof (YouTubeImport as unknown as { default: typeof YouTubeImport }).default === "function"
    ? (YouTubeImport as unknown as { default: typeof YouTubeImport }).default
    : YouTubeImport;

interface NowPlayingBarProps {
  song: NowPlaying | null;
  onVote: (songId: number) => void;
  onMarkPlayed: (songId: number) => void;
  onVideoError: (songId: number) => void;
  onSkipBack?: () => void;
  onSkipForward?: () => void;
}

export function NowPlayingBar({
  song,
  onVote,
  onMarkPlayed,
  onVideoError,
  onSkipBack,
  onSkipForward,
}: NowPlayingBarProps): ReactNode {
  const { isPlaying, setIsPlaying, progress, setProgress, volume, setVolume, isMuted, setIsMuted } =
    useNowPlaying();

  const playerRef = useRef<YouTubePlayer | null>(null);
  const errorFiredRef = useRef(false);
  const userUnmutedRef = useRef(false);
  const progressIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [isMounted, setIsMounted] = useState(false);

  useEffect(() => {
    setIsMounted(true);
  }, []);

  // Reset error flag and reload video when song changes
  useEffect(() => {
    errorFiredRef.current = false;
    setProgress(0);
    if (playerRef.current?.getIframe()) {
      if (song?.youtube_id) {
        playerRef.current.loadVideoById(song.youtube_id);
        if (userUnmutedRef.current) {
          playerRef.current.unMute();
          setIsMuted(false);
        }
      }
    }
  }, [song?.youtube_id, setProgress, setIsMuted]);

  // Progress tracking
  useEffect(() => {
    if (progressIntervalRef.current) {
      clearInterval(progressIntervalRef.current);
    }
    if (isPlaying && playerRef.current) {
      progressIntervalRef.current = setInterval(() => {
        const current = playerRef.current?.getCurrentTime() ?? 0;
        const duration = playerRef.current?.getDuration() ?? 0;
        if (duration > 0) {
          setProgress(current / duration);
        }
      }, 500);
    }
    return () => {
      if (progressIntervalRef.current) clearInterval(progressIntervalRef.current);
    };
  }, [isPlaying, setProgress]);

  function handleReady(event: YouTubeEvent): void {
    playerRef.current = event.target;
    if (userUnmutedRef.current) {
      event.target.unMute();
      setIsMuted(false);
    } else {
      event.target.mute();
    }
    event.target.playVideo();
    setIsPlaying(true);
  }

  function handleStateChange(event: YouTubeEvent<number>): void {
    // 1 = playing, 2 = paused
    if (event.data === 1) setIsPlaying(true);
    if (event.data === 2) setIsPlaying(false);
  }

  function handleError(): void {
    if (errorFiredRef.current || !song) return;
    errorFiredRef.current = true;
    playerRef.current = null;
    onVideoError(song.id);
  }

  function handleEnded(): void {
    if (!song) return;
    setIsPlaying(false);
    setProgress(0);
    onMarkPlayed(song.id);
  }

  function handlePlayPause(): void {
    if (!playerRef.current) return;
    if (isPlaying) {
      playerRef.current.pauseVideo();
    } else {
      playerRef.current.playVideo();
    }
  }

  function handleVolumeChange(e: React.ChangeEvent<HTMLInputElement>): void {
    const newVolume = Number.parseFloat(e.target.value);
    setVolume(newVolume);
    if (playerRef.current) {
      playerRef.current.setVolume(newVolume * 100);
      if (newVolume === 0) {
        playerRef.current.mute();
        setIsMuted(true);
      } else {
        playerRef.current.unMute();
        userUnmutedRef.current = true;
        setIsMuted(false);
      }
    }
  }

  function handleUnmute(): void {
    if (!playerRef.current) return;
    playerRef.current.unMute();
    playerRef.current.setVolume(volume * 100);
    userUnmutedRef.current = true;
    setIsMuted(false);
  }

  const thumbnail = song?.thumbnail_url ?? (song ? `https://img.youtube.com/vi/${song.youtube_id}/mqdefault.jpg` : null);
  const durationSeconds = song?.duration_seconds ?? 0;
  const currentSeconds = Math.floor(progress * durationSeconds);

  function formatTime(seconds: number): string {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m}:${String(s).padStart(2, "0")}`;
  }

  return (
    <div className="fixed bottom-0 left-0 right-0 z-50 flex h-[72px] items-center justify-between border-t border-border bg-surface px-5">
      {/* Hidden YouTube iframe — audio only */}
      {isMounted && song && (
        <div className="absolute h-0 w-0 overflow-hidden opacity-0 pointer-events-none">
          <YouTube
            key={song.youtube_id}
            videoId={song.youtube_id}
            opts={{
              playerVars: {
                autoplay: 1,
                mute: 1,
                controls: 0,
                rel: 0,
                modestbranding: 1,
                origin: typeof window !== "undefined" ? window.location.origin : "",
              },
            }}
            onReady={handleReady}
            onStateChange={handleStateChange}
            onError={handleError}
            onEnd={handleEnded}
          />
        </div>
      )}

      {/* Left: song info */}
      <div className="flex w-[300px] items-center gap-3.5 overflow-hidden">
        {song && thumbnail ? (
          <>
            <img
              src={thumbnail}
              alt={song.title}
              className="h-12 w-12 shrink-0 rounded-md object-cover"
            />
            <div className="flex min-w-0 flex-col gap-0.5">
              <span className="truncate text-[13px] font-semibold text-text-primary">
                {song.title}
              </span>
              <span className="truncate text-[11px] text-text-muted">
                by @{song.added_by_name}
              </span>
            </div>
          </>
        ) : (
          <span className="text-sm text-text-muted">Nothing playing right now</span>
        )}
      </div>

      {/* Center: controls + progress */}
      <div className="flex flex-col items-center gap-1.5">
        <div className="flex items-center gap-5">
          <button
            type="button"
            onClick={onSkipBack}
            disabled={!onSkipBack}
            className="cursor-pointer text-text-secondary transition-colors hover:text-text-primary disabled:opacity-30 disabled:cursor-not-allowed"
            aria-label="Previous"
          >
            <SkipBack size={18} />
          </button>
          <button
            type="button"
            onClick={song ? handlePlayPause : undefined}
            disabled={!song}
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-green-accent transition-opacity hover:opacity-90 disabled:opacity-30 disabled:cursor-not-allowed"
            aria-label={isPlaying ? "Pause" : "Play"}
          >
            {isPlaying ? (
              <Pause size={16} className="text-page-bg" />
            ) : (
              <Play size={16} className="text-page-bg" />
            )}
          </button>
          <button
            type="button"
            onClick={onSkipForward}
            disabled={!onSkipForward}
            className="cursor-pointer text-text-secondary transition-colors hover:text-text-primary disabled:opacity-30 disabled:cursor-not-allowed"
            aria-label="Next"
          >
            <SkipForward size={18} />
          </button>
        </div>
        <div className="flex items-center gap-2">
          <span className="font-mono text-[10px] text-text-muted">{formatTime(currentSeconds)}</span>
          <div className="relative h-1 w-[320px] overflow-hidden rounded-full bg-surface-elevated">
            <div
              className="h-full rounded-full bg-green-accent transition-all duration-500"
              style={{ width: `${progress * 100}%` }}
            />
          </div>
          <span className="font-mono text-[10px] text-text-muted">{formatTime(durationSeconds)}</span>
        </div>
      </div>

      {/* Right: vote + live + volume */}
      <div className="flex w-[300px] items-center justify-end gap-4">
        {song && (
          <button
            type="button"
            onClick={() => onVote(song.id)}
            className="flex cursor-pointer items-center gap-1.5 rounded-full bg-surface-elevated px-3 py-1.5 transition-colors hover:bg-surface-hover"
          >
            <ChevronUp size={16} className="text-green-accent" strokeWidth={2.5} />
            <span className="font-mono text-[13px] font-semibold text-text-primary">
              {song.vote_count}
            </span>
          </button>
        )}
        {song && (
          <div className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-green-accent" />
            <span className="text-[10px] font-bold tracking-[1px] text-green-accent">LIVE</span>
          </div>
        )}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={song && isMuted ? handleUnmute : undefined}
            className="cursor-pointer text-text-secondary transition-colors hover:text-text-primary"
            aria-label="Volume"
          >
            <Volume2 size={16} />
          </button>
          <input
            type="range"
            min="0"
            max="1"
            step="0.05"
            value={isMuted ? 0 : volume}
            onChange={handleVolumeChange}
            className="h-1 w-20 cursor-pointer accent-text-secondary"
            aria-label="Volume slider"
          />
        </div>
      </div>
    </div>
  );
}
```

**Step 2: Type-check**

```bash
pnpm -r typecheck
```

Expected: No errors.

**Step 3: Commit**

```bash
git add packages/web/src/components/NowPlayingBar.tsx
git commit -m "feat: add NowPlayingBar component with hidden YouTube player"
```

---

## Task 3: Wire NowPlayingBar into App Shell

**Files:**
- Modify: `packages/web/src/routes/_app.tsx`

Mount `NowPlayingProvider` and `NowPlayingBar` in the shell. Add bottom padding to the main content area so it doesn't hide behind the bar.

**Step 1: Update `_app.tsx`**

The shell needs:
1. Import `NowPlayingProvider` and `NowPlayingBar`
2. Import `NowPlayingBarWrapper` (a wrapper component that fetches the current song and mutations)
3. Wrap the layout in `NowPlayingProvider`
4. Add `NowPlayingBar` below `<Outlet />`
5. Add `pb-[72px]` to the main content element

Replace `packages/web/src/routes/_app.tsx` with:

```tsx
import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { Loader2, Menu } from "lucide-react";
import { createContext, type ReactNode, useContext, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PLAYLIST_POLL_INTERVAL_MS } from "@music-player/shared";
import { DemoBanner } from "../components/DemoBanner.js";
import { NowPlayingBar } from "../components/NowPlayingBar.js";
import { Sidebar } from "../components/Sidebar.js";
import { NowPlayingProvider } from "../contexts/NowPlayingContext.js";
import { useRealtimeQueue } from "../hooks/useRealtimeQueue.js";
import {
  fetchNowPlaying,
  markSongPlayed,
  reportUnplayable,
} from "../lib/playlist.js";
import { toggleVote } from "../lib/voting.js";

export const OfflineContext = createContext(false);

interface ModeSwitchContextValue {
  isModeSwitching: boolean;
  startModeSwitch: () => void;
  stopModeSwitch: () => void;
}

const ModeSwitchContext = createContext<ModeSwitchContextValue>({
  isModeSwitching: false,
  startModeSwitch: () => {},
  stopModeSwitch: () => {},
});

export function useModeSwitch(): ModeSwitchContextValue {
  return useContext(ModeSwitchContext);
}

export const Route = createFileRoute("/_app")({
  beforeLoad: ({ context }) => {
    if (!context.user) {
      throw redirect({ to: "/login" });
    }
  },
  component: AppLayout,
  pendingComponent: AppLayoutPending,
});

function AppLayout(): ReactNode {
  const { isOffline } = useRealtimeQueue();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [isModeSwitching, setIsModeSwitching] = useState(false);
  const { user } = Route.useRouteContext();
  const isDemo = user?.is_demo ?? false;

  const modeSwitchValue: ModeSwitchContextValue = {
    isModeSwitching,
    startModeSwitch: () => setIsModeSwitching(true),
    stopModeSwitch: () => setIsModeSwitching(false),
  };

  return (
    <NowPlayingProvider>
      <ModeSwitchContext.Provider value={modeSwitchValue}>
        <OfflineContext.Provider value={isOffline}>
          {isModeSwitching && (
            <div className="fixed inset-0 z-[100] flex items-center justify-center bg-page-bg/90 backdrop-blur-sm">
              <div className="flex flex-col items-center gap-4">
                <Loader2 size={48} className="animate-spin text-green-accent" />
                <p className="text-lg font-medium text-text-primary">
                  {isDemo ? "Exiting demo mode..." : "Launching demo mode..."}
                </p>
              </div>
            </div>
          )}
          <div className="flex h-dvh w-full bg-page-bg">
            {sidebarOpen && (
              <button
                type="button"
                className="fixed inset-0 z-40 cursor-default bg-overlay md:hidden"
                onClick={() => setSidebarOpen(false)}
                aria-label="Close navigation menu"
              />
            )}

            <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />

            <main className="flex flex-1 flex-col gap-5 overflow-y-auto px-4 py-4 pb-[72px] md:gap-7 md:px-8 md:py-6 md:pb-[72px] lg:px-10 lg:py-8 lg:pb-[72px]">
              {isDemo && <DemoBanner />}

              {isOffline && !isDemo && (
                <div className="fixed top-0 left-0 right-0 z-50 flex items-center justify-center gap-2 bg-yellow-accent px-4 py-2">
                  <span className="text-sm font-semibold text-page-bg">
                    You're offline — reconnecting...
                  </span>
                </div>
              )}

              {isDemo && <div className="h-6" />}

              <div className="flex items-center gap-3 md:hidden">
                <button
                  type="button"
                  onClick={() => setSidebarOpen(true)}
                  className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-text-secondary transition-colors duration-200 hover:text-text-primary"
                  aria-label="Open navigation menu"
                >
                  <Menu size={20} />
                </button>
                <span className="font-jakarta text-lg font-bold text-green-accent">SilentiumFM</span>
              </div>

              <Outlet />
            </main>
          </div>

          <NowPlayingBarWrapper />
        </OfflineContext.Provider>
      </ModeSwitchContext.Provider>
    </NowPlayingProvider>
  );
}

function NowPlayingBarWrapper(): ReactNode {
  const queryClient = useQueryClient();

  const { data: nowPlaying } = useQuery({
    queryKey: ["now-playing"],
    queryFn: () => fetchNowPlaying(),
    refetchInterval: PLAYLIST_POLL_INTERVAL_MS,
    staleTime: PLAYLIST_POLL_INTERVAL_MS,
  });

  const voteMutation = useMutation({
    mutationFn: (songId: number) => toggleVote({ data: { song_id: songId } }),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["now-playing"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-stats"] });
      queryClient.invalidateQueries({ queryKey: ["playlist-today"] });
    },
  });

  const markPlayedMutation = useMutation({
    mutationFn: (songId: number) => markSongPlayed({ data: { song_id: songId } }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["now-playing"] });
      queryClient.invalidateQueries({ queryKey: ["playlist-today"] });
    },
  });

  const reportUnplayableMutation = useMutation({
    mutationFn: (songId: number) => reportUnplayable({ data: { song_id: songId } }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["now-playing"] });
      queryClient.invalidateQueries({ queryKey: ["playlist-today"] });
    },
  });

  return (
    <NowPlayingBar
      song={nowPlaying ?? null}
      onVote={(id) => voteMutation.mutate(id)}
      onMarkPlayed={(id) => markPlayedMutation.mutate(id)}
      onVideoError={(id) => reportUnplayableMutation.mutate(id)}
    />
  );
}

function AppLayoutPending(): ReactNode {
  return (
    <div className="flex h-dvh w-full items-center justify-center bg-page-bg">
      <Loader2 size={32} className="animate-spin text-green-accent" />
    </div>
  );
}

export function PagePending(): ReactNode {
  return (
    <div className="flex flex-1 items-center justify-center">
      <Loader2 size={32} className="animate-spin text-green-accent" />
    </div>
  );
}
```

**Step 2: Type-check**

```bash
pnpm -r typecheck
```

Expected: No errors.

**Step 3: Commit**

```bash
git add packages/web/src/routes/_app.tsx
git commit -m "feat: mount NowPlayingBar in app shell with NowPlayingProvider"
```

---

## Task 4: Build AddSongSection Component

**Files:**
- Create: `packages/web/src/components/AddSongSection.tsx`

Extract the add-song functionality from the old `/add` route into a standalone component for embedding in the dashboard. Preserves URL input, debounced preview, embed test, and add mutation. Removes the "Recent Additions" sidebar (replaced by the playlist queue).

**Step 1: Create AddSongSection**

Create `packages/web/src/components/AddSongSection.tsx`:

```tsx
import type { SongPreview, TodayCount } from "@music-player/shared";
import { DAILY_SONG_LIMIT, PREVIEW_DEBOUNCE_MS } from "@music-player/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Clock, Link, Plus, Timer, Music } from "lucide-react";
import type { ReactNode } from "react";
import { useContext, useEffect, useRef, useState } from "react";
import type { YouTubeEvent } from "react-youtube";
import YouTubeImport from "react-youtube";
import { addSong, getTodayCount, previewSong } from "../lib/songs.js";
import { OfflineContext } from "../routes/_app.js";

const YouTube =
  typeof (YouTubeImport as unknown as { default: typeof YouTubeImport }).default === "function"
    ? (YouTubeImport as unknown as { default: typeof YouTubeImport }).default
    : YouTubeImport;

interface AddSongSectionProps {
  initialTodayCount?: TodayCount;
}

export function AddSongSection({ initialTodayCount }: AddSongSectionProps): ReactNode {
  const isOffline = useContext(OfflineContext);
  const queryClient = useQueryClient();

  const [url, setUrl] = useState("");
  const [debouncedUrl, setDebouncedUrl] = useState("");
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [embedBlocked, setEmbedBlocked] = useState(false);
  const [embedChecking, setEmbedChecking] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      setDebouncedUrl(url);
    }, PREVIEW_DEBOUNCE_MS);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [url]);

  const { data: todayCount } = useQuery<TodayCount>({
    queryKey: ["songs", "today-count"],
    queryFn: () => getTodayCount(),
    initialData: initialTodayCount,
    staleTime: 30_000,
  });

  const {
    data: preview,
    error: previewError,
    isFetching: isPreviewing,
  } = useQuery<SongPreview>({
    queryKey: ["songs", "preview", debouncedUrl],
    queryFn: () => previewSong({ data: { youtube_url: debouncedUrl } }),
    enabled: debouncedUrl.length > 0,
    retry: false,
    staleTime: 60_000,
  });

  const previewVideoId = preview?.youtube_id;
  useEffect(() => {
    if (previewVideoId) {
      setEmbedBlocked(false);
      setEmbedChecking(true);
    }
  }, [previewVideoId]);

  const addMutation = useMutation({
    mutationFn: () => addSong({ data: { youtube_url: url } }),
    onSuccess: () => {
      setUrl("");
      setDebouncedUrl("");
      setSubmitError(null);
      queryClient.invalidateQueries({ queryKey: ["songs", "today-count"] });
      queryClient.invalidateQueries({ queryKey: ["playlist-today"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-stats"] });
    },
    onError: (error: Error) => {
      setSubmitError(error.message);
    },
  });

  const isAtLimit = (todayCount?.count ?? 0) >= DAILY_SONG_LIMIT;
  const isAddDisabled =
    !url ||
    !preview ||
    isAtLimit ||
    addMutation.isPending ||
    isOffline ||
    embedBlocked ||
    embedChecking;

  return (
    <div className="flex flex-col gap-3.5 rounded-xl bg-surface p-5">
      <span className="font-jakarta text-base font-bold text-text-primary">Add a Song</span>

      {/* Input row */}
      <div className="flex items-center gap-2.5">
        <div className="flex flex-1 items-center gap-2.5 rounded-lg bg-surface-elevated px-3.5 py-2.5">
          <Link size={14} className="shrink-0 text-text-muted" />
          <input
            id="youtube-url"
            type="url"
            value={url}
            onChange={(e) => {
              setUrl(e.target.value);
              setSubmitError(null);
              setEmbedBlocked(false);
              setEmbedChecking(false);
            }}
            placeholder="https://youtube.com/watch?v=..."
            disabled={isAtLimit}
            className="w-full bg-transparent text-[13px] text-text-primary placeholder:text-text-muted focus:outline-none disabled:text-text-muted"
          />
        </div>
        <button
          type="button"
          onClick={() => addMutation.mutate()}
          disabled={isAddDisabled}
          title={isOffline ? "Offline — adding songs unavailable" : undefined}
          className="flex cursor-pointer items-center gap-1.5 rounded-lg bg-green-accent px-[18px] py-2.5 text-[13px] font-semibold text-page-bg transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Plus size={14} />
          {addMutation.isPending ? "Adding..." : embedChecking ? "Verifying..." : "Add Song"}
        </button>
      </div>

      {/* Errors */}
      {(submitError ?? (previewError instanceof Error ? previewError.message : null)) && (
        <p className="text-sm text-red-accent">
          {submitError ?? (previewError instanceof Error ? previewError.message : null)}
        </p>
      )}
      {embedBlocked && (
        <div className="flex items-center gap-2 text-sm text-red-accent">
          <AlertTriangle size={14} className="shrink-0" />
          <span>This video cannot be played outside YouTube. Please try a different video.</span>
        </div>
      )}
      {isAtLimit && (
        <p className="text-sm font-medium text-orange-accent">
          Daily limit reached. Come back tomorrow!
        </p>
      )}

      {/* Preview card */}
      {isPreviewing && (
        <div className="flex animate-pulse items-center gap-3.5 rounded-lg bg-surface-elevated p-3">
          <div className="h-16 w-[100px] shrink-0 rounded-md bg-text-muted/20" />
          <div className="flex flex-col gap-2">
            <div className="h-3 w-40 rounded bg-text-muted/20" />
            <div className="h-2.5 w-28 rounded bg-text-muted/20" />
          </div>
        </div>
      )}
      {preview && !isPreviewing && (
        <SongPreviewCard
          preview={preview}
          onEmbedPlayable={() => setEmbedChecking(false)}
          onEmbedBlocked={() => {
            setEmbedChecking(false);
            setEmbedBlocked(true);
          }}
        />
      )}

      {/* Hidden embed test iframe */}
    </div>
  );
}

interface SongPreviewCardProps {
  preview: SongPreview;
  onEmbedPlayable: () => void;
  onEmbedBlocked: () => void;
}

function SongPreviewCard({ preview, onEmbedPlayable, onEmbedBlocked }: SongPreviewCardProps): ReactNode {
  return (
    <div className="relative flex items-center gap-3.5 rounded-lg bg-surface-elevated p-3">
      <img
        src={preview.thumbnail_url}
        alt={preview.title}
        className="h-16 w-[100px] shrink-0 rounded-md object-cover"
      />
      <div className="flex min-w-0 flex-col gap-1">
        <p className="truncate text-[13px] font-semibold text-text-primary">{preview.title}</p>
        <p className="text-[11px] text-text-secondary">{preview.channel ?? preview.youtube_id}</p>
        <div className="flex items-center gap-2.5">
          {preview.duration_seconds && (
            <div className="flex items-center gap-1">
              <Timer size={11} className="text-text-muted" />
              <span className="font-mono text-[11px] text-text-muted">
                {Math.floor(preview.duration_seconds / 60)}:{String(preview.duration_seconds % 60).padStart(2, "0")}
              </span>
            </div>
          )}
          {preview.genre && (
            <div className="flex items-center gap-1">
              <Music size={11} className="text-text-muted" />
              <span className="text-[11px] text-text-muted">{preview.genre}</span>
            </div>
          )}
        </div>
      </div>
      {/* Hidden embed test */}
      <div className="absolute h-0 w-0 overflow-hidden opacity-0 pointer-events-none">
        <EmbedTest videoId={preview.youtube_id} onPlayable={onEmbedPlayable} onBlocked={onEmbedBlocked} />
      </div>
    </div>
  );
}

interface EmbedTestProps {
  videoId: string;
  onPlayable: () => void;
  onBlocked: () => void;
}

function EmbedTest({ videoId, onPlayable, onBlocked }: EmbedTestProps): ReactNode {
  const settledRef = useRef(false);

  function handleReady(event: YouTubeEvent): void {
    event.target.mute();
    event.target.playVideo();
  }

  function handleStateChange(event: YouTubeEvent<number>): void {
    if (event.data === 1 && !settledRef.current) {
      settledRef.current = true;
      event.target.pauseVideo();
      onPlayable();
    }
  }

  function handleError(_event: YouTubeEvent<number>): void {
    if (settledRef.current) return;
    settledRef.current = true;
    onBlocked();
  }

  return (
    <YouTube
      key={videoId}
      videoId={videoId}
      opts={{ playerVars: { autoplay: 0, mute: 1, controls: 0 } }}
      onReady={handleReady}
      onStateChange={handleStateChange}
      onError={handleError}
    />
  );
}
```

> **Note:** `SongPreview` type — check `packages/shared/src/types.ts` for the exact fields (`channel`, `genre`, `duration_seconds`). Adjust field names if needed.

**Step 2: Check SongPreview type fields**

```bash
grep -n "SongPreview" packages/shared/src/types.ts
```

Adjust `preview.channel` and `preview.genre` to match the actual field names in the type.

**Step 3: Type-check**

```bash
pnpm -r typecheck
```

Expected: No errors.

**Step 4: Commit**

```bash
git add packages/web/src/components/AddSongSection.tsx
git commit -m "feat: extract AddSongSection component from /add route"
```

---

## Task 5: Build PlaylistQueueSection Component with Framer Motion Animation

**Files:**
- Create: `packages/web/src/components/PlaylistQueueSection.tsx`

Queue table with inline vote buttons, sorted by vote count descending, Framer Motion layout animations on reorder, and vote button scale pulse on click.

**Step 1: Create PlaylistQueueSection**

Create `packages/web/src/components/PlaylistQueueSection.tsx`:

```tsx
import type { PlaylistResponse, PlaylistSong } from "@music-player/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowUpDown, ChevronUp, Info, Repeat } from "lucide-react";
import type { ReactNode } from "react";
import { useState } from "react";
import { BlockButton } from "./BlockButton.js";
import { FlagButton } from "./FlagButton.js";
import { flagSong, unflagSong } from "../lib/flags.js";
import { formatDuration } from "../lib/format.js";
import { toggleVote } from "../lib/voting.js";
import { youtubeThumbnail } from "../lib/youtube.js";

interface PlaylistQueueSectionProps {
  data: PlaylistResponse | undefined;
  userId: string | undefined;
  isAdmin: boolean;
}

export function PlaylistQueueSection({
  data,
  userId,
  isAdmin,
}: PlaylistQueueSectionProps): ReactNode {
  const queryClient = useQueryClient();

  const voteMutation = useMutation({
    mutationFn: (songId: number) => toggleVote({ data: { song_id: songId } }),
    onMutate: async (songId) => {
      await queryClient.cancelQueries({ queryKey: ["playlist-today"] });
      const prev = queryClient.getQueryData<PlaylistResponse>(["playlist-today"]);
      if (prev) {
        queryClient.setQueryData<PlaylistResponse>(["playlist-today"], {
          ...prev,
          songs: prev.songs.map((s) =>
            s.id === songId ? { ...s, vote_count: s.vote_count + 1 } : s,
          ),
        });
      }
      return { prev };
    },
    onError: (_err, _songId, context) => {
      if (context?.prev !== undefined) {
        queryClient.setQueryData(["playlist-today"], context.prev);
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["playlist-today"] });
      queryClient.invalidateQueries({ queryKey: ["now-playing"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-stats"] });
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
  });

  if (!data) return null;

  // Sort songs by vote count descending for display
  const sortedSongs = [...data.songs].sort((a, b) => b.vote_count - a.vote_count);

  return (
    <div className="flex flex-col gap-2 rounded-xl bg-surface p-5 overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between">
        <span className="font-jakarta text-sm font-bold text-text-primary">Playlist Queue</span>
        <div className="flex items-center gap-1.5 rounded-md bg-green-accent px-2.5 py-1">
          <ArrowUpDown size={12} className="text-page-bg" />
          <span className="text-[11px] font-semibold text-page-bg">Sort by Votes</span>
        </div>
      </div>

      {/* Banners */}
      {data.is_fallback && <FallbackBanner fallbackDate={data.fallback_date} />}
      {data.is_replay && <ReplayBanner />}

      {/* Table head */}
      {sortedSongs.length > 0 && (
        <>
          <div className="flex w-full items-center gap-2.5 px-3 py-1.5">
            <span className="w-6 text-[10px] font-semibold uppercase tracking-wider text-text-muted">#</span>
            <span className="w-9" />
            <span className="flex-1 text-[10px] font-semibold uppercase tracking-wider text-text-muted">Title</span>
            <span className="w-20 text-[10px] font-semibold uppercase tracking-wider text-text-muted">Added By</span>
            <span className="w-[60px] text-[10px] font-semibold uppercase tracking-wider text-text-muted">Duration</span>
            <span className="w-[60px] text-right text-[10px] font-semibold uppercase tracking-wider text-text-muted">Votes</span>
          </div>
          <div className="h-px w-full bg-border" />
        </>
      )}

      {/* Songs list with animation */}
      {sortedSongs.length === 0 ? (
        <p className="py-4 text-center text-sm text-text-muted">
          No songs in today's playlist yet. Add songs to get started!
        </p>
      ) : (
        <div className="flex flex-col gap-0.5 overflow-y-auto">
          <AnimatePresence initial={false}>
            {sortedSongs.map((song, index) => (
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
                  isAdmin={isAdmin}
                  userFlagged={song.user_flagged}
                  isReplay={data.is_replay}
                  onVote={(songId) => voteMutation.mutate(songId)}
                  onFlag={(songId, reason) => flagMutation.mutate({ song_id: songId, reason })}
                  onUnflag={(songId) => unflagMutation.mutate({ song_id: songId })}
                />
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      )}
    </div>
  );
}

// ── Row ───────────────────────────────────────────────────────────────

const rankVariants: Record<"top" | "normal", string> = {
  top: "text-green-accent",
  normal: "text-text-secondary",
};

interface PlaylistQueueRowProps {
  song: PlaylistSong;
  rank: number;
  isOwnSong: boolean;
  isAdmin: boolean;
  userFlagged: boolean;
  isReplay: boolean;
  onVote: (songId: number) => void;
  onFlag: (songId: number, reason?: string) => void;
  onUnflag: (songId: number) => void;
}

function PlaylistQueueRow({
  song,
  rank,
  isOwnSong,
  isAdmin,
  userFlagged,
  isReplay,
  onVote,
  onFlag,
  onUnflag,
}: PlaylistQueueRowProps): ReactNode {
  const [voteAnimating, setVoteAnimating] = useState(false);
  const rankStyle = rank <= 3 ? "top" : "normal";
  const thumbnail = song.thumbnail_url ?? youtubeThumbnail(song.youtube_id);

  function handleVote(): void {
    setVoteAnimating(true);
    onVote(song.id);
    setTimeout(() => setVoteAnimating(false), 300);
  }

  return (
    <div className="flex w-full items-center gap-2.5 rounded-md px-3 py-2 transition-colors hover:bg-surface-elevated">
      <span className={`w-6 font-mono text-xs font-semibold ${rankVariants[rankStyle]}`}>
        {rank}
      </span>
      <img
        src={thumbnail}
        alt={song.title}
        className="h-9 w-9 shrink-0 rounded-md object-cover"
      />
      <div className="flex flex-1 flex-col gap-0.5 overflow-hidden">
        <span className="truncate text-xs font-semibold text-text-primary">{song.title}</span>
        {isReplay && (
          <div className="flex items-center gap-1">
            <Repeat size={10} className="text-orange-accent" />
            <span className="text-[10px] text-orange-accent">Replay</span>
          </div>
        )}
      </div>
      <span className="w-20 truncate text-[11px] text-text-secondary">@{song.added_by_name}</span>
      <span className="w-[60px] font-mono text-[11px] text-text-muted">
        {formatDuration(song.duration_seconds)}
      </span>
      <div className="flex w-[60px] justify-end">
        <motion.button
          type="button"
          onClick={handleVote}
          animate={voteAnimating ? { scale: [1, 1.25, 1] } : { scale: 1 }}
          transition={{ duration: 0.3 }}
          className="flex cursor-pointer items-center gap-1.5 rounded-full bg-surface-elevated px-3 py-1.5 transition-colors hover:bg-surface-hover"
        >
          <ChevronUp size={14} className="text-green-accent" strokeWidth={2.5} />
          <span className="font-mono text-[11px] font-semibold text-text-primary">
            {song.vote_count}
          </span>
        </motion.button>
      </div>
      <div className="flex items-center gap-1">
        <FlagButton
          songId={song.id}
          isOwnSong={isOwnSong}
          userFlagged={userFlagged}
          onFlag={onFlag}
          onUnflag={onUnflag}
        />
        <BlockButton youtubeId={song.youtube_id} title={song.title} isAdmin={isAdmin} />
      </div>
    </div>
  );
}

// ── Banners ───────────────────────────────────────────────────────────

interface FallbackBannerProps {
  fallbackDate: string | null;
}

function FallbackBanner({ fallbackDate }: FallbackBannerProps): ReactNode {
  return (
    <div className="flex items-center gap-2 rounded-lg bg-surface-elevated px-4 py-2.5">
      <Info size={14} className="text-yellow-accent" />
      <span className="text-xs text-text-secondary">
        Queue is empty — playing yesterday's favorites
        {fallbackDate ? ` (${fallbackDate})` : ""}
      </span>
    </div>
  );
}

function ReplayBanner(): ReactNode {
  return (
    <div className="flex items-center gap-2 rounded-lg bg-surface-elevated px-4 py-2.5">
      <Repeat size={14} className="text-orange-accent" />
      <span className="text-xs text-text-secondary">
        All songs played — replaying in vote order
      </span>
    </div>
  );
}
```

**Step 2: Type-check**

```bash
pnpm -r typecheck
```

Expected: No errors.

**Step 3: Commit**

```bash
git add packages/web/src/components/PlaylistQueueSection.tsx
git commit -m "feat: add PlaylistQueueSection with Framer Motion vote animations"
```

---

## Task 6: Rewrite Dashboard Page (`_app/index.tsx`)

**Files:**
- Modify: `packages/web/src/routes/_app/index.tsx`

Replace the existing dashboard with the combined view: header + stats + AddSongSection + PlaylistQueueSection. Remove the old NowPlayingPanel, UpNextPanel, LuckySkipButton from this route (those live in the shell now). Fetch all required data in the loader.

**Step 1: Rewrite `_app/index.tsx`**

```tsx
import type { DashboardStats, PlaylistResponse, TodayCount } from "@music-player/shared";
import { DAILY_SONG_LIMIT, PLAYLIST_POLL_INTERVAL_MS } from "@music-player/shared";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Clock, Disc, Heart } from "lucide-react";
import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { AddSongSection } from "../../components/AddSongSection.js";
import { PlaylistQueueSection } from "../../components/PlaylistQueueSection.js";
import { Skeleton } from "../../components/Skeleton.js";
import { fetchDashboardStats, fetchTodayPlaylist } from "../../lib/playlist.js";
import { getTodayCount } from "../../lib/songs.js";
import { PagePending } from "../_app.js";

export const Route = createFileRoute("/_app/")({
  pendingComponent: PagePending,
  loader: async () => {
    const [stats, playlist, todayCount] = await Promise.all([
      fetchDashboardStats(),
      fetchTodayPlaylist(),
      getTodayCount(),
    ]);
    return { stats, playlist, todayCount };
  },
  component: DashboardPage,
});

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

function DashboardPage(): ReactNode {
  const { user } = Route.useRouteContext();
  const loaderData = Route.useLoaderData();

  const { data: stats, isPending: isStatsPending } = useQuery({
    queryKey: ["dashboard-stats"],
    queryFn: () => fetchDashboardStats(),
    initialData: loaderData.stats,
    refetchInterval: PLAYLIST_POLL_INTERVAL_MS,
    staleTime: PLAYLIST_POLL_INTERVAL_MS,
  });

  const { data: playlist } = useSuspenseQuery({
    queryKey: ["playlist-today"],
    queryFn: () => fetchTodayPlaylist(),
    initialData: loaderData.playlist,
    refetchInterval: PLAYLIST_POLL_INTERVAL_MS,
    staleTime: PLAYLIST_POLL_INTERVAL_MS,
  });

  const resetCountdown = useResetCountdown();

  const userLimit = stats?.user_song_limit ?? DAILY_SONG_LIMIT;
  const votesLeft = (stats?.daily_vote_limit ?? 10) - (stats?.user_votes_today ?? 0);

  return (
    <div className="flex flex-col gap-5">
      {/* Header */}
      <DashboardHeader
        resetCountdown={resetCountdown}
        userSongsToday={stats?.user_songs_today ?? 0}
        userLimit={userLimit}
        votesLeft={votesLeft}
      />

      {/* Stats row */}
      {isStatsPending ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 md:gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: static skeleton list
            <Skeleton key={i} className="h-24 rounded-xl" />
          ))}
        </div>
      ) : (
        <StatsRow stats={stats ?? null} />
      )}

      {/* Add a Song */}
      <AddSongSection initialTodayCount={loaderData.todayCount} />

      {/* Playlist Queue */}
      <PlaylistQueueSection
        data={playlist ?? undefined}
        userId={user?.slack_id}
        isAdmin={user?.is_admin ?? false}
      />
    </div>
  );
}

// ── Dashboard Header ──────────────────────────────────────────────────

interface DashboardHeaderProps {
  resetCountdown: string;
  userSongsToday: number;
  userLimit: number;
  votesLeft: number;
}

function DashboardHeader({
  resetCountdown,
  userSongsToday,
  userLimit,
  votesLeft,
}: DashboardHeaderProps): ReactNode {
  return (
    <div className="flex items-center justify-between">
      <div className="flex flex-col gap-0.5">
        <h1 className="font-jakarta text-2xl font-bold text-text-primary">
          {getGreeting()}!
        </h1>
        <p className="text-[13px] text-text-secondary">
          Here&apos;s what&apos;s playing at the office today
        </p>
      </div>
      <div className="flex items-center gap-3">
        <span className="text-[11px] text-text-muted">Resets in</span>
        <div className="rounded-md bg-surface-elevated px-2.5 py-1">
          <span className="font-mono text-xs font-semibold text-green-accent">{resetCountdown}</span>
        </div>
        <div className="flex items-center gap-2 rounded-full bg-surface px-3.5 py-1.5">
          <Disc size={14} className="text-orange-accent" />
          <span className="font-mono text-[11px] font-medium text-text-secondary">
            {userSongsToday}/{userLimit} added
          </span>
        </div>
        <div className="flex items-center gap-2 rounded-full bg-surface px-3.5 py-1.5">
          <Heart size={14} className="text-red-accent" />
          <span className="font-mono text-[11px] font-medium text-text-secondary">
            {votesLeft} votes left
          </span>
        </div>
      </div>
    </div>
  );
}

// ── Stats Row ─────────────────────────────────────────────────────────

interface StatsRowProps {
  stats: DashboardStats | null;
}

function StatsRow({ stats }: StatsRowProps): ReactNode {
  const userLimit = stats?.user_song_limit ?? DAILY_SONG_LIMIT;

  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 md:gap-4">
      <StatCard
        label="Songs Today"
        value={String(stats?.songs_today ?? 0)}
        valueColor="text-green-accent"
      />
      <StatCard
        label="Total Votes"
        value={String(stats?.total_votes ?? 0)}
        valueColor="text-text-primary"
      />
      <StatCard
        label="Daily Quota"
        value={`${stats?.user_songs_today ?? 0}/${userLimit}`}
        valueColor="text-orange-accent"
      />
      <StatCard
        label="Active Users"
        value={String(stats?.active_users ?? 0)}
        valueColor="text-yellow-accent"
      />
    </div>
  );
}

interface StatCardProps {
  label: string;
  value: string;
  valueColor: string;
}

function StatCard({ label, value, valueColor }: StatCardProps): ReactNode {
  return (
    <div className="flex flex-col gap-1 rounded-xl bg-surface p-5">
      <span className={`font-mono text-[32px] font-bold ${valueColor}`}>{value}</span>
      <span className="text-[13px] text-text-secondary">{label}</span>
    </div>
  );
}

// ── Reset Countdown Hook ──────────────────────────────────────────────

import { HCM_TIMEZONE } from "@music-player/shared";

function useResetCountdown(): string {
  const [countdown, setCountdown] = useState(() => computeCountdown());

  useEffect(() => {
    const interval = setInterval(() => {
      setCountdown(computeCountdown());
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  return countdown;
}

function computeCountdown(): string {
  const now = new Date();
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: HCM_TIMEZONE,
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
    hour12: false,
  });
  const parts = formatter.formatToParts(now);
  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
  const minute = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  const second = Number(parts.find((p) => p.type === "second")?.value ?? 0);
  const totalSecondsLeft = 24 * 3600 - (hour * 3600 + minute * 60 + second);
  const h = Math.floor(totalSecondsLeft / 3600);
  const m = Math.floor((totalSecondsLeft % 3600) / 60);
  const s = totalSecondsLeft % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}
```

> **Note:** Check `DashboardStats` type in `packages/shared/src/types.ts` for exact field names (`daily_vote_limit`, `user_votes_today`, `user_song_limit`). Use what actually exists in the type.

**Step 2: Type-check**

```bash
pnpm -r typecheck
```

Fix any field name mismatches from the actual `DashboardStats` type.

**Step 3: Commit**

```bash
git add packages/web/src/routes/_app/index.tsx
git commit -m "feat: rewrite dashboard as combined view with stats, add-song, and playlist queue"
```

---

## Task 7: Delete Old Routes + Update Sidebar

**Files:**
- Delete: `packages/web/src/routes/_app/playlist.tsx`
- Delete: `packages/web/src/routes/_app/add.tsx`
- Delete: `packages/web/src/routes/_app/voting.tsx`
- Modify: `packages/web/src/components/Sidebar.tsx`

**Step 1: Delete the three old route files**

```bash
rm packages/web/src/routes/_app/playlist.tsx
rm packages/web/src/routes/_app/add.tsx
rm packages/web/src/routes/_app/voting.tsx
```

**Step 2: Update Sidebar NAV_ITEMS**

In `packages/web/src/components/Sidebar.tsx`, replace the `NAV_ITEMS` array with the reduced set matching the design. Also remove unused icon imports:

```tsx
// Remove these imports:
// CirclePlus, FlaskConical, History, ListMusic, ThumbsUp

// Keep these imports:
// Ban, Flag, LayoutDashboard, Puzzle, Trophy, Users

const NAV_ITEMS: NavItemConfig[] = [
  { icon: LayoutDashboard, label: "Dashboard", to: "/" },
  { icon: Trophy, label: "Leaderboard", to: "/leaderboard" },
  { icon: Ban, label: "Blacklist", to: "/admin/blacklist", adminOnly: true },
  { icon: Puzzle, label: "Extension", to: "/admin/extension", adminOnly: true },
  { icon: Users, label: "Users", to: "/admin/users", adminOnly: true },
  { icon: Flag, label: "Flagged", to: "/admin/flagged", adminOnly: true },
];
```

**Step 3: Type-check and lint**

```bash
pnpm -r typecheck && pnpm lint
```

Fix any lint errors about unused imports.

**Step 4: Commit**

```bash
git add packages/web/src/components/Sidebar.tsx
git rm packages/web/src/routes/_app/playlist.tsx packages/web/src/routes/_app/add.tsx packages/web/src/routes/_app/voting.tsx
git commit -m "feat: remove /playlist /add /voting routes and simplify sidebar nav"
```

---

## Task 8: Final Verification

**Step 1: Run full type-check**

```bash
pnpm -r typecheck
```

Expected: No errors.

**Step 2: Run linter**

```bash
pnpm lint
```

Expected: No errors or warnings.

**Step 3: Fix any lint issues**

```bash
pnpm lint:fix
```

**Step 4: Verify routeTree.gen.ts auto-updated**

The TanStack Router dev server auto-generates `routeTree.gen.ts`. Start the dev server and confirm the file no longer contains `/playlist`, `/add`, `/voting` routes:

```bash
grep -n "playlist\|/add\|/voting" packages/web/src/routeTree.gen.ts
```

Expected: No matches (or only as comments/imports if router re-gen hasn't run — start dev to trigger it).

**Step 5: Manual smoke test checklist**

- [ ] Navigate to `/` — see combined dashboard with header, stats, add-song section, playlist queue
- [ ] Paste a YouTube URL — see preview card appear after debounce
- [ ] Click "Add Song" — song appears in queue
- [ ] Click vote button on a song — count increments optimistically, row reorders with animation
- [ ] Navigate to `/leaderboard` — NowPlayingBar visible at bottom
- [ ] Navigate to `/admin/blacklist` — NowPlayingBar still visible
- [ ] NowPlayingBar shows current song with thumbnail, title, added-by
- [ ] Play/pause button works
- [ ] Volume slider changes audio
- [ ] `/playlist`, `/add`, `/voting` return 404

**Step 6: Final commit**

```bash
git add -A
git commit -m "chore: final typecheck and lint pass for combined dashboard UI"
```
