import { DEFAULT_GENRE_LIST } from "@music-player/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { Ban, X } from "lucide-react";
import type { ReactNode } from "react";
import { useState } from "react";
import { AdminNav } from "../../../components/AdminNav.js";
import { BlockSongModal } from "../../../components/admin/BlockSongModal.js";
import { GenreToggle, YouTubeThumbnail } from "../../../components/admin/GenreToggle.js";
import { ShieldDoodle } from "../../../components/doodles/index.js";
import { PageWrapper } from "../../../components/PageWrapper.js";
import { RouteErrorFallback } from "../../../components/RouteErrorFallback.js";
import { requireAdmin } from "../../../lib/admin.js";
import {
  blockSong,
  fetchBlacklistedSongs,
  fetchBlockedGenres,
  setGenreBlock,
  unblockSong,
} from "../../../lib/blacklist.js";

export const Route = createFileRoute("/_app/admin/blacklist")({
  errorComponent: RouteErrorFallback,
  beforeLoad: async ({ context }) => {
    if (!context.user?.is_admin) {
      throw redirect({ to: "/" });
    }

    const result = await requireAdmin();

    if (!result) {
      throw redirect({ to: "/" });
    }
  },
  component: BlacklistPage,
});

// ── Main Page ─────────────────────────────────────────────────────────

function BlacklistPage(): ReactNode {
  const queryClient = useQueryClient();
  const [showModal, setShowModal] = useState(false);
  const [pendingUnblockId, setPendingUnblockId] = useState<string | null>(null);

  const { data: blacklistedSongs = [] } = useQuery({
    queryKey: ["blacklisted-songs"],
    queryFn: () => fetchBlacklistedSongs(),
  });

  const { data: blockedGenres = [] } = useQuery({
    queryKey: ["blocked-genres"],
    queryFn: () => fetchBlockedGenres(),
  });

  const blockMutation = useMutation({
    mutationFn: (vars: { youtube_id: string; title: string; reason?: string }) =>
      blockSong({ data: vars }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["blacklisted-songs"] });
      setShowModal(false);
    },
    onError: (err: Error) => {
      console.error("Failed to block song:", err);
    },
  });

  const unblockMutation = useMutation({
    mutationFn: (youtube_id: string) => unblockSong({ data: { youtube_id } }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["blacklisted-songs"] });
    },
    onError: (err: Error) => {
      console.error("Failed to unblock song:", err);
    },
    onSettled: () => {
      setPendingUnblockId(null);
    },
  });

  const genreMutation = useMutation({
    mutationFn: (vars: { genre: string; blocked: boolean }) => setGenreBlock({ data: vars }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["blocked-genres"] });
    },
    onError: (err: Error) => {
      console.error("Failed to update genre block:", err);
    },
  });

  const blockedGenreNames = new Set(blockedGenres.map((g) => g.genre));

  const allKnownGenres = Array.from(
    new Set([...DEFAULT_GENRE_LIST, ...blockedGenres.map((g) => g.genre)]),
  ).sort();

  const allowedDisplayGenres = DEFAULT_GENRE_LIST.filter((g) => !blockedGenreNames.has(g));

  function formatDate(iso: string): string {
    const d = new Date(iso);
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  }

  return (
    <PageWrapper
      title="Blacklist & Genre Control"
      subtitle="Manage blocked songs and restricted genres"
    >
      {showModal && (
        <BlockSongModal
          onClose={() => setShowModal(false)}
          onBlock={(youtubeId, title, reason) =>
            blockMutation.mutate({ youtube_id: youtubeId, title, reason })
          }
          isPending={blockMutation.isPending}
        />
      )}

      <AdminNav />

      {/* Block Song button */}
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => setShowModal(true)}
          data-demo-target="blacklist-block-button"
          className="focus-ring flex cursor-pointer items-center gap-2 self-start rounded-lg bg-red-accent px-4 py-2.5 text-sm-plus font-semibold text-text-primary transition-all duration-200 hover:brightness-110 sm:self-auto"
        >
          <Ban size={16} />
          Block Song
        </button>
      </div>

      {/* Two-column content */}
      <div className="flex flex-col gap-6 lg:flex-1 lg:flex-row lg:overflow-hidden">
        {/* Blocked Songs Panel */}
        <div
          data-demo-target="blacklist-songs-panel"
          className="flex flex-col gap-3 rounded-xl bg-surface p-6 lg:flex-1 lg:overflow-hidden"
        >
          <h2 className="font-jakarta text-lg font-bold text-text-primary">Blocked Songs</h2>
          <div className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto">
            {blacklistedSongs.length === 0 && (
              <div className="flex flex-col items-center gap-3 py-8">
                <ShieldDoodle className="h-24 w-20 text-accent-primary/50" />
                <p className="text-sm-plus text-text-muted">No songs are currently blocked.</p>
                <p className="text-xs text-text-secondary">The playlist is open to all genres!</p>
              </div>
            )}
            {blacklistedSongs.map((song) => (
              <div
                key={song.youtube_id}
                data-demo-target={`blacklist-song-${song.youtube_id}`}
                className="flex items-center gap-3 rounded-lg bg-surface-elevated px-4 py-3"
              >
                <YouTubeThumbnail youtubeId={song.youtube_id} />
                {/* Info */}
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="truncate text-sm font-semibold text-text-primary">
                    {song.title}
                  </span>
                  {song.reason && (
                    <span className="text-xs-plus text-red-accent">Reason: {song.reason}</span>
                  )}
                </div>
                {/* Meta */}
                <div className="flex shrink-0 flex-col items-end gap-0.5">
                  <span className="text-xs-plus text-text-muted">by @{song.blocked_by_name}</span>
                  <span className="text-xs-plus text-text-muted">
                    {formatDate(song.blocked_at)}
                  </span>
                </div>
                {/* Unblock button */}
                <button
                  type="button"
                  onClick={() => {
                    setPendingUnblockId(song.youtube_id);
                    unblockMutation.mutate(song.youtube_id);
                  }}
                  disabled={pendingUnblockId === song.youtube_id}
                  aria-label={`Unblock ${song.title}`}
                  className="focus-ring ml-1 shrink-0 cursor-pointer text-text-muted hover:text-text-primary disabled:opacity-50"
                >
                  <X size={16} />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Genre Panel */}
        <div
          data-demo-target="blacklist-genres-panel"
          className="flex w-full shrink-0 flex-col gap-5 rounded-xl bg-surface p-6 lg:w-[420px] lg:overflow-hidden"
        >
          <div className="flex flex-col gap-1">
            <h2 className="font-jakarta text-lg font-bold text-text-primary">Blocked Genres</h2>
            <p className="text-xs text-text-secondary">
              Toggle genres on/off to control what can be added to the playlist
            </p>
          </div>

          {/* Genre toggles */}
          <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto">
            {allKnownGenres.map((genre) => (
              <GenreToggle
                key={genre}
                genre={genre}
                isBlocked={blockedGenreNames.has(genre)}
                onToggle={(g, blocked) => genreMutation.mutate({ genre: g, blocked })}
                isPending={genreMutation.isPending}
              />
            ))}
          </div>

          {/* Allowed genres chips */}
          <div
            data-demo-target="blacklist-allowed-genres"
            className="flex shrink-0 flex-col gap-2.5"
          >
            <span className="text-sm-plus font-semibold text-text-secondary">Allowed Genres</span>
            <div className="flex flex-wrap gap-2">
              {allowedDisplayGenres.map((genre) => (
                <span
                  key={genre}
                  className="rounded-full bg-surface-elevated px-3 py-1.5 text-xs font-medium text-text-primary"
                >
                  {genre}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </PageWrapper>
  );
}
