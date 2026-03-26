import type { NowPlaying } from "@music-player/shared";
import { REALTIME_POLL_INTERVAL_MS } from "@music-player/shared";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { AddSongSection } from "../../components/AddSongSection.js";
import { PageWrapper } from "../../components/PageWrapper.js";
import { PlaylistQueueSection } from "../../components/PlaylistQueueSection.js";
import { RouteErrorFallback } from "../../components/RouteErrorFallback.js";
import { fetchNowPlaying, fetchTodayPlaylist } from "../../lib/playlist.js";
import { getTodayCount } from "../../lib/songs.js";
import { PagePending } from "../_app.js";

export const Route = createFileRoute("/_app/")({
  errorComponent: RouteErrorFallback,
  pendingComponent: PagePending,
  loader: async () => {
    const [playlist, todayCount] = await Promise.all([fetchTodayPlaylist(), getTodayCount()]);
    return { playlist, todayCount };
  },
  component: DashboardPage,
});

function DashboardPage(): ReactNode {
  const { user } = Route.useRouteContext();
  const loaderData = Route.useLoaderData();

  const { data: playlist } = useSuspenseQuery({
    queryKey: ["playlist-today"],
    queryFn: () => fetchTodayPlaylist(),
    initialData: loaderData.playlist,
    staleTime: REALTIME_POLL_INTERVAL_MS,
  });

  // Subscribe to cache only — NowPlayingBarWrapper already polls ["now-playing"]
  const { data: nowPlaying } = useQuery<NowPlaying | null>({
    queryKey: ["now-playing"],
    queryFn: () => fetchNowPlaying(),
    staleTime: REALTIME_POLL_INTERVAL_MS,
  });

  return (
    <PageWrapper>
      {/* Stats row */}
      {/* Add a Song */}
      <AddSongSection initialTodayCount={loaderData.todayCount} isAdmin={user?.is_admin ?? false} />

      {/* Playlist Queue */}
      <PlaylistQueueSection
        data={playlist ?? undefined}
        userId={user?.slack_id}
        isAdmin={user?.is_admin ?? false}
        nowPlayingId={nowPlaying?.id ?? null}
        nowPlayingStreamState={nowPlaying?.stream_state ?? null}
      />
    </PageWrapper>
  );
}
