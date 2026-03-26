import { DEV_USER_SLACK_ID, REALTIME_POLL_INTERVAL_MS } from "@music-player/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { Menu } from "lucide-react";
import {
  createContext,
  lazy,
  type ReactNode,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { DemoBanner } from "../components/DemoBanner.js";
import {
  MusicNoteDoodle,
  SleepyHeadphonesDoodle,
  VinylDoodle,
} from "../components/doodles/index.js";
import { emitLocalReaction, FloatingReactionLayer } from "../components/FloatingReactionLayer.js";
import { KaraokeConfirmModal } from "../components/KaraokeConfirmModal.js";
import { KaraokeOverlay } from "../components/KaraokeOverlay.js";
import { NowPlayingBar } from "../components/NowPlayingBar.js";
import { RouteErrorFallback } from "../components/RouteErrorFallback.js";
import { Sidebar } from "../components/Sidebar.js";
import { SwitchSongConfirmModal } from "../components/SwitchSongConfirmModal.js";
import { useKaraokeMode } from "../hooks/useKaraokeMode.js";
import { useRealtimeQueue } from "../hooks/useRealtimeQueue.js";
import { GuidedDemoProvider } from "../lib/guided-demo-context.js";
import { disableKaraokeMode, enableKaraokeMode } from "../lib/karaoke.js";
import { KaraokeOverlayContext, useKaraokeOverlay } from "../lib/karaoke-overlay-context.js";
import { muteSong, unmuteSong } from "../lib/muted-songs.js";
import {
  fetchNowPlaying,
  fetchTodayPlaylist,
  pauseBroadcast,
  playSong,
  resumeBroadcast,
  seekBroadcast,
  stopBroadcast,
} from "../lib/playlist.js";
import { toggleReaction } from "../lib/reactions.js";
import { fetchSkipStatus, submitLuckySkip } from "../lib/skips.js";
import { reconnectSocket } from "../lib/socket.js";
import {
  persistStoredLastNonZeroVolume,
  persistStoredVolume,
  readStoredLastNonZeroVolume,
  readStoredVolume,
  VOLUME_CHANGED_EVENT,
} from "../lib/volume.js";

const AdminBroadcastControls = lazy(async () => {
  const module = await import("../components/AdminBroadcastControls.js");
  return { default: module.AdminBroadcastControls };
});

const GuidedDemoDriver = lazy(async () => {
  const module = await import("../components/GuidedDemoDriver.js");
  return { default: module.GuidedDemoDriver };
});

const GuidedDemoFlowPicker = lazy(async () => {
  const module = await import("../components/GuidedDemoFlowPicker.js");
  return { default: module.GuidedDemoFlowPicker };
});

function isOutsideScheduleError(err: Error): boolean {
  return err.message === "Outside scheduled playback window";
}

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
  errorComponent: RouteErrorFallback,
  component: AppLayout,
  pendingComponent: AppLayoutPending,
});

function AppLayout(): ReactNode {
  const { isOffline } = useRealtimeQueue();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [isModeSwitching, setIsModeSwitching] = useState(false);
  const [showKaraokeOverlay, setShowKaraokeOverlay] = useState(false);
  const { user } = Route.useRouteContext();
  const isDemo = user?.is_demo ?? false;
  const { data: nowPlayingForKaraoke, isPending: isAppDataPending } = useQuery({
    queryKey: ["now-playing"],
    queryFn: () => fetchNowPlaying(),
    staleTime: REALTIME_POLL_INTERVAL_MS,
  });
  const { karaokeMode } = useKaraokeMode(
    nowPlayingForKaraoke?.karaoke_active,
    nowPlayingForKaraoke?.karaoke_video_ready,
  );
  const startModeSwitch = useCallback(() => setIsModeSwitching(true), []);
  const stopModeSwitch = useCallback(() => setIsModeSwitching(false), []);
  const closeSidebar = useCallback(() => setSidebarOpen(false), []);
  const openSidebar = useCallback(() => setSidebarOpen(true), []);

  const isAdmin = user?.is_admin ?? false;

  const [showKaraokeConfirmDialog, setShowKaraokeConfirmDialog] = useState(false);

  const karaokeMutation = useMutation({
    mutationFn: (enable: boolean) =>
      enable ? enableKaraokeMode({ data: {} }) : disableKaraokeMode({ data: {} }),
  });

  const handleEnableKaraoke = useCallback((): void => {
    setShowKaraokeConfirmDialog(true);
  }, []);

  const handleDisableKaraoke = useCallback((): void => {
    karaokeMutation.mutate(false);
  }, [karaokeMutation]);

  // Standby/radio mode: karaoke only starts when a song is already playing.
  // If nothing is playing, the server returns 409 and nothing happens.
  const handleConfirmKaraoke = useCallback((): void => {
    setShowKaraokeConfirmDialog(false);
    karaokeMutation.mutate(true);
  }, [karaokeMutation]);

  // Auto-close overlay when karaoke mode ends
  useEffect(() => {
    if (!karaokeMode) setShowKaraokeOverlay(false);
  }, [karaokeMode]);

  // After a hard reload in demo mode, the socket auto-connects without the
  // demo query param.  Reconnect it into the correct room.
  useEffect(() => {
    if (isDemo) {
      reconnectSocket(true);
    }
  }, [isDemo]);

  const modeSwitchValue = useMemo<ModeSwitchContextValue>(
    () => ({
      isModeSwitching,
      startModeSwitch,
      stopModeSwitch,
    }),
    [isModeSwitching, startModeSwitch, stopModeSwitch],
  );

  const karaokeOverlayValue = useMemo(
    () => ({
      showOverlay: showKaraokeOverlay,
      setShowOverlay: setShowKaraokeOverlay,
      onEnableKaraoke: handleEnableKaraoke,
      onDisableKaraoke: handleDisableKaraoke,
      isAdmin,
    }),
    [showKaraokeOverlay, handleEnableKaraoke, handleDisableKaraoke, isAdmin],
  );

  if (isAppDataPending) {
    return <AppLayoutPending />;
  }

  return (
    <KaraokeOverlayContext.Provider value={karaokeOverlayValue}>
      <ModeSwitchContext.Provider value={modeSwitchValue}>
        <OfflineContext.Provider value={isOffline}>
          <GuidedDemoProvider>
            {isModeSwitching && (
              <div className="fixed inset-0 z-[100] flex items-center justify-center bg-page-bg/90 backdrop-blur-sm">
                <div className="flex flex-col items-center gap-4">
                  <VinylDoodle className="h-12 w-12 text-green-accent" />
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
                  onClick={closeSidebar}
                  aria-label="Close navigation menu"
                />
              )}

              <Sidebar open={sidebarOpen} onClose={closeSidebar} />

              <main className="flex flex-1 flex-col gap-5 overflow-y-auto px-4 py-4 pb-16 sm:pb-(--spacing-bar-height) md:gap-7 md:px-8 md:py-6 md:pb-(--spacing-bar-height) lg:px-10 lg:py-8 lg:pb-(--spacing-bar-height)">
                {isDemo && <DemoBanner />}

                {isOffline && !isDemo && (
                  <div className="fixed top-0 left-0 right-0 z-50 flex items-center justify-center gap-2 bg-yellow-accent px-4 py-2">
                    <SleepyHeadphonesDoodle className="h-5 w-5 text-page-bg/80" />
                    <span className="text-sm font-semibold text-page-bg">
                      You're offline — reconnecting...
                    </span>
                  </div>
                )}

                {isDemo && <div className="h-6" />}

                <div className="flex items-center gap-3 md:hidden">
                  <button
                    type="button"
                    onClick={openSidebar}
                    className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-text-secondary transition-colors duration-200 hover:text-text-primary"
                    aria-label="Open navigation menu"
                  >
                    <Menu size={20} />
                  </button>
                  <span className="font-jakarta text-lg font-bold text-green-accent">
                    SilentiumFM
                  </span>
                  {user?.slack_id === DEV_USER_SLACK_ID && (
                    <span className="rounded bg-green-accent/20 px-1.5 py-0.5 font-jakarta text-[10px] font-semibold text-green-accent">
                      dev
                    </span>
                  )}
                </div>

                <Outlet />
              </main>
            </div>

            <NowPlayingBarWrapper />
            <Suspense fallback={null}>
              <GuidedDemoFlowPicker isDemo={isDemo} />
            </Suspense>
            {isDemo && (
              <Suspense fallback={null}>
                <GuidedDemoDriver />
              </Suspense>
            )}
          </GuidedDemoProvider>
        </OfflineContext.Provider>
      </ModeSwitchContext.Provider>
      {showKaraokeConfirmDialog && (
        <KaraokeConfirmModal
          onConfirm={handleConfirmKaraoke}
          onCancel={() => setShowKaraokeConfirmDialog(false)}
        />
      )}
    </KaraokeOverlayContext.Provider>
  );
}

function NowPlayingBarWrapper(): ReactNode {
  const queryClient = useQueryClient();
  const { user } = Route.useRouteContext();

  const [showAdminControls, setShowAdminControls] = useState(() => {
    if (typeof window === "undefined") return false;
    return localStorage.getItem("adminControlsVisible") !== "false";
  });
  const [pendingNextSong, setPendingNextSong] = useState<{ id: number; title: string } | null>(
    null,
  );
  const [pendingOutsideScheduleSong, setPendingOutsideScheduleSong] = useState<{
    id: number;
  } | null>(null);
  const { data: nowPlaying, isPending: isNowPlayingPending } = useQuery({
    queryKey: ["now-playing"],
    queryFn: () => fetchNowPlaying(),
    staleTime: REALTIME_POLL_INTERVAL_MS,
  });

  // Read from cache only — DashboardPage already polls ["playlist-today"]
  const { data: playlist } = useQuery({
    queryKey: ["playlist-today"],
    queryFn: () => fetchTodayPlaylist(),
    staleTime: REALTIME_POLL_INTERVAL_MS,
  });

  const { data: skipStatus } = useQuery({
    queryKey: ["skip-status"],
    queryFn: () => fetchSkipStatus(),
    staleTime: REALTIME_POLL_INTERVAL_MS,
  });

  const pauseMutation = useMutation({
    mutationFn: () => pauseBroadcast(),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["now-playing"] });
    },
  });

  const resumeMutation = useMutation({
    mutationFn: () => resumeBroadcast(),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["now-playing"] });
    },
  });

  const stopMutation = useMutation({
    mutationFn: () => stopBroadcast(),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["now-playing"] });
      queryClient.invalidateQueries({ queryKey: ["playlist-today"] });
    },
  });

  const switchSongMutation = useMutation({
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
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["now-playing"] });
      queryClient.invalidateQueries({ queryKey: ["playlist-today"] });
    },
    onError: (_err: Error, vars) => {
      if (isOutsideScheduleError(_err)) {
        setPendingOutsideScheduleSong({ id: vars.songId });
      }
    },
  });

  const seekMutation = useMutation({
    mutationFn: (seekSeconds: number) => seekBroadcast({ data: { seek_seconds: seekSeconds } }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["now-playing"] });
    },
  });

  const songMuteMutation = useMutation({
    mutationFn: (songId: number) => muteSong({ data: { song_id: songId } }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["playlist-today"] });
    },
  });

  const songUnmuteMutation = useMutation({
    mutationFn: (youtubeId: string) => unmuteSong({ data: { youtube_id: youtubeId } }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["playlist-today"] });
    },
  });

  const skipMutation = useMutation({
    mutationFn: (songId: number) => submitLuckySkip({ data: { song_id: songId } }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["now-playing"] });
      queryClient.invalidateQueries({ queryKey: ["playlist-today"] });
      queryClient.invalidateQueries({ queryKey: ["skip-status"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-stats"] });
    },
  });

  const { karaokeMode, videoReady, videoReadyPayload } = useKaraokeMode(
    nowPlaying?.karaoke_active,
    nowPlaying?.karaoke_video_ready,
  );
  const { showOverlay: showKaraokeOverlay, setShowOverlay: setShowKaraokeOverlay } =
    useKaraokeOverlay();

  const karaokePictureInPictureRef = useRef<(() => Promise<void>) | null>(null);
  const [karaokeVolume, setKaraokeVolume] = useState(() => readStoredVolume() ?? 0.8);
  const [karaokeMuted, setKaraokeMuted] = useState(() => (readStoredVolume() ?? 0.8) === 0);
  const [karaokeLastNonZeroVolume, setKaraokeLastNonZeroVolume] = useState(() => {
    const stored = readStoredLastNonZeroVolume();
    return stored !== null && stored > 0 ? stored : 0.8;
  });

  useEffect(() => {
    function syncKaraokeVolumeFromStorage(): void {
      const storedVolume = readStoredVolume() ?? 0.8;
      const storedLastNonZero = readStoredLastNonZeroVolume() ?? 0.8;
      setKaraokeVolume(storedVolume);
      setKaraokeMuted(storedVolume === 0);
      setKaraokeLastNonZeroVolume(storedLastNonZero > 0 ? storedLastNonZero : 0.8);
    }

    window.addEventListener(VOLUME_CHANGED_EVENT, syncKaraokeVolumeFromStorage);
    return () => {
      window.removeEventListener(VOLUME_CHANGED_EVENT, syncKaraokeVolumeFromStorage);
    };
  }, []);

  const handleKaraokeVolumeChange = useCallback((nextVolume: number): void => {
    setKaraokeVolume(nextVolume);
    setKaraokeMuted(nextVolume === 0);
    persistStoredVolume(nextVolume);

    if (nextVolume > 0) {
      setKaraokeLastNonZeroVolume(nextVolume);
      persistStoredLastNonZeroVolume(nextVolume);
    }
  }, []);

  const handleKaraokeMuteToggle = useCallback((): void => {
    if (karaokeMuted || karaokeVolume === 0) {
      const restored = Math.max(karaokeLastNonZeroVolume, 0.05);
      handleKaraokeVolumeChange(restored);
      return;
    }

    handleKaraokeVolumeChange(0);
  }, [handleKaraokeVolumeChange, karaokeLastNonZeroVolume, karaokeMuted, karaokeVolume]);

  const reactionMutation = useMutation({
    mutationFn: (params: { song_id: number; emoji: string }) => toggleReaction({ data: params }),
  });

  const handleToggleReaction = useCallback(
    (songId: number, emoji: string): void => {
      emitLocalReaction(songId, emoji);
      reactionMutation.mutate({ song_id: songId, emoji });
    },
    [reactionMutation],
  );

  const nowPlayingReactions = useMemo(() => {
    if (!nowPlaying || !playlist) return [];
    const match = playlist.songs.find((s) => s.id === nowPlaying.id);
    return match?.reactions ?? [];
  }, [nowPlaying, playlist]);

  const handleSeekBroadcast = useCallback(
    (seconds: number): void => {
      if (nowPlaying?.stream_state === "processing") return;
      seekMutation.mutate(seconds);
    },
    [nowPlaying?.stream_state, seekMutation],
  );

  const handleToggleAdminControls = useCallback((): void => {
    setShowAdminControls((prev) => {
      const next = !prev;
      localStorage.setItem("adminControlsVisible", String(next));
      return next;
    });
  }, []);

  const handlePause = useCallback((): void => {
    pauseMutation.mutate();
  }, [pauseMutation]);

  const handleResume = useCallback((): void => {
    resumeMutation.mutate();
  }, [resumeMutation]);

  const handleStop = useCallback((): void => {
    stopMutation.mutate();
  }, [stopMutation]);

  function confirmOutsideScheduleSwitch(): void {
    if (!pendingOutsideScheduleSong) return;
    switchSongMutation.mutate({
      songId: pendingOutsideScheduleSong.id,
      forceOutsideSchedule: true,
    });
    setPendingOutsideScheduleSong(null);
  }

  function playNextSong(): void {
    if (!nowPlaying) return;

    const songs = playlist?.songs ?? [];
    // Pick the top-ranked song that isn't the current one (= queue #1)
    const nextSong = songs.find((song) => song.id !== nowPlaying.id);
    if (!nextSong) return;

    setPendingNextSong({ id: nextSong.id, title: nextSong.title });
  }

  function confirmNextSong(): void {
    if (!pendingNextSong) return;
    switchSongMutation.mutate({ songId: pendingNextSong.id });
    setPendingNextSong(null);
  }

  return (
    <>
      <NowPlayingBar
        song={nowPlaying ?? null}
        isLoading={isNowPlayingPending}
        isAdmin={user?.is_admin ?? false}
        user={user}
        karaokeMode={karaokeMode}
        videoReady={videoReady}
        showKaraokeOverlay={showKaraokeOverlay}
        onToggleKaraokeOverlay={() => setShowKaraokeOverlay(!showKaraokeOverlay)}
        onEnterKaraokePictureInPicture={() => {
          void karaokePictureInPictureRef.current?.();
        }}
        karaokeVolume={karaokeVolume}
        karaokeMuted={karaokeMuted}
        onKaraokeVolumeChange={handleKaraokeVolumeChange}
        onKaraokeMuteToggle={handleKaraokeMuteToggle}
        userFlaggedNowPlaying={
          nowPlaying
            ? (playlist?.songs.find((s) => s.id === nowPlaying.id)?.user_flagged ?? false)
            : false
        }
        userMutedNowPlaying={
          nowPlaying
            ? (playlist?.muted_youtube_ids?.includes(nowPlaying.youtube_id) ?? false)
            : false
        }
        onMuteSong={(songId) => songMuteMutation.mutate(songId)}
        onUnmuteSong={(youtubeId) => songUnmuteMutation.mutate(youtubeId)}
        onSeekBroadcast={handleSeekBroadcast}
        isSeekPending={seekMutation.isPending}
        showAdminControls={showAdminControls}
        onNextSong={user?.is_admin ? playNextSong : undefined}
        onToggleAdminControls={handleToggleAdminControls}
        onPauseBroadcast={handlePause}
        onResumeBroadcast={handleResume}
        onStopBroadcast={handleStop}
        isBroadcastControlPending={
          pauseMutation.isPending || resumeMutation.isPending || stopMutation.isPending
        }
        isSongSwitchPending={switchSongMutation.isPending}
        skipUsed={skipStatus?.used ?? false}
        skipFeatureEnabled={skipStatus?.feature_enabled ?? true}
        onSkip={(songId) => skipMutation.mutate(songId)}
        isSkipPending={skipMutation.isPending}
        reactions={nowPlayingReactions}
        currentUserId={user?.slack_id ?? null}
        onToggleReaction={handleToggleReaction}
        isReactionPending={reactionMutation.isPending}
      />
      <FloatingReactionLayer
        nowPlayingSongId={nowPlaying?.id ?? null}
        initialReactions={nowPlayingReactions}
        currentUserId={user?.slack_id ?? null}
      />
      {karaokeMode && nowPlaying && (
        <KaraokeOverlay
          key={nowPlaying.youtube_id}
          isVisible={showKaraokeOverlay}
          onClose={() => setShowKaraokeOverlay(false)}
          song={nowPlaying}
          videoReady={videoReady}
          videoStartedAtMs={
            videoReadyPayload?.startedAt ?? nowPlaying.karaoke_video_started_at_ms ?? null
          }
          videoCodecs={videoReadyPayload?.codecs ?? null}
          videoVolume={karaokeVolume}
          videoMuted={karaokeMuted}
          onVideoVolumeChange={handleKaraokeVolumeChange}
          onVideoMuteToggle={handleKaraokeMuteToggle}
          pictureInPictureRef={karaokePictureInPictureRef}
        />
      )}
      {user?.is_admin && showAdminControls && (
        <Suspense fallback={null}>
          <AdminBroadcastControls
            song={nowPlaying ?? null}
            onPauseBroadcast={handlePause}
            onResumeBroadcast={handleResume}
            onStopBroadcast={handleStop}
            onNextSong={playNextSong}
            isBroadcastControlPending={
              pauseMutation.isPending || resumeMutation.isPending || stopMutation.isPending
            }
            isSongSwitchPending={switchSongMutation.isPending}
          />
        </Suspense>
      )}

      {pendingNextSong && (
        <SwitchSongConfirmModal
          songTitle={pendingNextSong.title}
          onConfirm={confirmNextSong}
          onCancel={() => setPendingNextSong(null)}
        />
      )}
      {pendingOutsideScheduleSong && (
        <SwitchSongConfirmModal
          songTitle="Outside schedule"
          message="Currently outside the configured playback window. Start playback anyway?"
          confirmLabel="Start anyway"
          onConfirm={confirmOutsideScheduleSwitch}
          onCancel={() => setPendingOutsideScheduleSong(null)}
        />
      )}
    </>
  );
}

function AppLayoutPending(): ReactNode {
  return (
    <div className="flex h-dvh w-full items-center justify-center bg-page-bg">
      <VinylDoodle className="h-16 w-16 text-green-accent animate-spin [animation-duration:3s]" />
    </div>
  );
}

export function PagePending(): ReactNode {
  return (
    <div className="flex flex-1 flex-col items-center justify-center py-12">
      <MusicNoteDoodle className="h-16 w-16 text-accent-primary animate-bounce-gentle" />
      <p className="mt-4 text-text-secondary">Loading...</p>
    </div>
  );
}
