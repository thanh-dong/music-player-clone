import type { FlaggedSong } from "@music-player/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, redirect } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useState } from "react";
import { AdminNav } from "../../../components/AdminNav.js";
import { FlaggedSongRow } from "../../../components/admin/FlaggedSongRow.js";
import { FlaggedToolbar } from "../../../components/admin/FlaggedToolbar.js";
import { ShieldDoodle } from "../../../components/doodles/index.js";
import { PageWrapper } from "../../../components/PageWrapper.js";
import { RouteErrorFallback } from "../../../components/RouteErrorFallback.js";
import {
  bulkResolveFlagged,
  fetchFlaggedSongs,
  requireAdmin,
  resolveFlaggedSong,
} from "../../../lib/admin.js";

export const Route = createFileRoute("/_app/admin/flagged")({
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
  component: FlaggedPage,
});

// ── Helpers ────────────────────────────────────────────────────────────

function applyFilters(
  songs: FlaggedSong[],
  minFlags: number,
  dateFrom: string,
  dateTo: string,
): FlaggedSong[] {
  return songs.filter((song) => {
    if (song.flag_count < minFlags) return false;
    if (dateFrom && song.created_at < dateFrom) return false;
    if (dateTo && song.created_at > `${dateTo}T23:59:59`) return false;
    return true;
  });
}

// ── Main Page ─────────────────────────────────────────────────────────

function FlaggedPage(): ReactNode {
  const queryClient = useQueryClient();

  // Single-row pending state
  const [pendingRemoveId, setPendingRemoveId] = useState<number | null>(null);
  const [pendingReinstateId, setPendingReinstateId] = useState<number | null>(null);

  // Bulk selection
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());

  // Filters
  const [minFlags, setMinFlags] = useState(1);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const { data: flaggedSongs = [] } = useQuery({
    queryKey: ["admin-flagged-songs"],
    queryFn: () => fetchFlaggedSongs(),
  });

  const filtered = applyFilters(flaggedSongs, minFlags, dateFrom, dateTo);

  // Split into two sections
  const suspendedSongs = filtered.filter((s) => s.status === "suspended");
  const underWatchSongs = filtered.filter((s) => s.status === "active");

  const removeMutation = useMutation({
    mutationFn: (songId: number) =>
      resolveFlaggedSong({ data: { song_id: songId, action: "remove" } }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-flagged-songs"] });
    },
    onError: (err: Error) => {
      console.error("Failed to remove song:", err);
    },
    onSettled: () => {
      setPendingRemoveId(null);
    },
  });

  const reinstateMutation = useMutation({
    mutationFn: (songId: number) =>
      resolveFlaggedSong({ data: { song_id: songId, action: "reinstate" } }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-flagged-songs"] });
    },
    onError: (err: Error) => {
      console.error("Failed to reinstate song:", err);
    },
    onSettled: () => {
      setPendingReinstateId(null);
    },
  });

  const bulkMutation = useMutation({
    mutationFn: ({ song_ids, action }: { song_ids: number[]; action: "remove" | "reinstate" }) =>
      bulkResolveFlagged({ data: { song_ids, action } }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-flagged-songs"] });
      setSelectedIds(new Set());
    },
    onError: (err: Error) => {
      console.error("Bulk action failed:", err);
    },
  });

  function handleRemove(songId: number): void {
    setPendingRemoveId(songId);
    removeMutation.mutate(songId);
  }

  function handleReinstate(songId: number): void {
    setPendingReinstateId(songId);
    reinstateMutation.mutate(songId);
  }

  function handleToggleSelect(songId: number): void {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(songId)) {
        next.delete(songId);
      } else {
        next.add(songId);
      }
      return next;
    });
  }

  function handleBulkAction(action: "remove" | "reinstate"): void {
    const song_ids = Array.from(selectedIds);
    bulkMutation.mutate({ song_ids, action });
  }

  return (
    <PageWrapper title="Flagged Songs" subtitle="Review songs that have been flagged by users">
      <AdminNav />

      {/* Unified toolbar — filter or bulk actions */}
      <FlaggedToolbar
        minFlags={minFlags}
        dateFrom={dateFrom}
        dateTo={dateTo}
        onMinFlagsChange={setMinFlags}
        onDateFromChange={setDateFrom}
        onDateToChange={setDateTo}
        selectedCount={selectedIds.size}
        isBulkPending={bulkMutation.isPending}
        onBulkRemove={() => handleBulkAction("remove")}
        onBulkReinstate={() => handleBulkAction("reinstate")}
      />

      {/* Flagged songs list */}
      <div className="flex flex-col gap-4 overflow-hidden pb-32">
        {/* Suspended section */}
        <div
          data-demo-target="flagged-suspended"
          className="flex flex-1 flex-col gap-3 overflow-hidden rounded-xl bg-surface p-6"
        >
          <div className="flex items-center gap-2">
            <h2 className="font-jakarta text-lg font-bold text-text-primary">Suspended</h2>
            <span className="rounded-full bg-red-accent/10 px-2 py-0.5 text-sm-tight font-semibold text-red-accent">
              {suspendedSongs.length}
            </span>
          </div>

          <div className="flex flex-col gap-1.5 overflow-y-auto">
            {suspendedSongs.length === 0 ? (
              <div className="flex flex-col items-center gap-3 py-6">
                <ShieldDoodle className="h-20 w-16 text-accent-primary/50" />
                <p className="text-sm-plus text-text-muted">No suspended songs.</p>
                <p className="text-xs text-text-secondary">All clear! The queue is safe.</p>
              </div>
            ) : (
              suspendedSongs.map((song) => (
                <FlaggedSongRow
                  key={song.id}
                  song={song}
                  isSelected={selectedIds.has(song.id)}
                  onToggleSelect={handleToggleSelect}
                  onRemove={handleRemove}
                  onReinstate={handleReinstate}
                  isPendingRemove={pendingRemoveId === song.id}
                  isPendingReinstate={pendingReinstateId === song.id}
                />
              ))
            )}
          </div>
        </div>

        {/* Under Watch section */}
        <div
          data-demo-target="flagged-under-watch"
          className="flex flex-col gap-3 overflow-hidden rounded-xl bg-surface p-6"
        >
          <div className="flex items-center gap-2">
            <h2 className="font-jakarta text-lg font-bold text-text-primary">Under Watch</h2>
            <span className="rounded-full bg-amber-accent/10 px-2 py-0.5 text-sm-tight font-semibold text-amber-accent">
              {underWatchSongs.length}
            </span>
          </div>

          <div className="flex flex-col gap-1.5 overflow-y-auto">
            {underWatchSongs.length === 0 ? (
              <div className="flex flex-col items-center gap-3 py-6">
                <ShieldDoodle className="h-20 w-16 text-accent-secondary/50" />
                <p className="text-sm-plus text-text-muted">No songs under watch.</p>
                <p className="text-xs text-text-secondary">Everything is running smoothly!</p>
              </div>
            ) : (
              underWatchSongs.map((song) => (
                <FlaggedSongRow
                  key={song.id}
                  song={song}
                  isSelected={selectedIds.has(song.id)}
                  onToggleSelect={handleToggleSelect}
                  onRemove={handleRemove}
                  onReinstate={handleReinstate}
                  isPendingRemove={pendingRemoveId === song.id}
                  isPendingReinstate={pendingReinstateId === song.id}
                />
              ))
            )}
          </div>
        </div>
      </div>
    </PageWrapper>
  );
}
