import type { HistoryDate, HistorySnapshot, TodayCount } from "@music-player/shared";
import { DAILY_SONG_LIMIT, REALTIME_POLL_INTERVAL_MS } from "@music-player/shared";
import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Check, ListPlus, Music, Plus } from "lucide-react";
import type { ReactNode } from "react";
import { Suspense, useState } from "react";
import {
  CalendarDoodle,
  ClockDoodle,
  MusicNoteDoodle,
  VinylDoodle,
} from "../../components/doodles/index.js";
import { PageWrapper } from "../../components/PageWrapper.js";
import { RouteErrorFallback } from "../../components/RouteErrorFallback.js";
import { fetchHistoryDates, fetchHistorySnapshot } from "../../lib/history.js";
import { addSong, getTodayCount } from "../../lib/songs.js";
import { PagePending } from "../_app.js";

export const Route = createFileRoute("/_app/history")({
  errorComponent: RouteErrorFallback,
  pendingComponent: PagePending,
  loader: () => fetchHistoryDates(),
  component: HistoryPage,
});

// ── Page ─────────────────────────────────────────────────────────────

function HistoryPage(): ReactNode {
  const { user } = Route.useRouteContext();
  const isAdmin = user?.is_admin ?? false;

  const { data: dates } = useSuspenseQuery({
    queryKey: ["history", "dates"],
    queryFn: () => fetchHistoryDates(),
    staleTime: REALTIME_POLL_INTERVAL_MS,
  });

  const firstDate = dates?.[0]?.date ?? null;
  const [selectedDate, setSelectedDate] = useState<string | null>(firstDate);

  return (
    <PageWrapper title="History" subtitle="Browse past daily playlists">
      <div className="flex flex-1 flex-col gap-4 overflow-hidden md:flex-row md:gap-6">
        <DateList dates={dates ?? []} selectedDate={selectedDate} onSelect={setSelectedDate} />
        <Suspense fallback={<SnapshotPanelPending />}>
          {selectedDate ? <SnapshotPanel date={selectedDate} isAdmin={isAdmin} /> : <EmptyPanel />}
        </Suspense>
      </div>
    </PageWrapper>
  );
}

// ── Date List ────────────────────────────────────────────────────────

interface DateListProps {
  dates: HistoryDate[];
  selectedDate: string | null;
  onSelect: (date: string) => void;
}

const dateItemVariants: Record<"active" | "inactive", string> = {
  active: "bg-surface-elevated",
  inactive: "hover:bg-surface-hover",
};

function DateList({ dates, selectedDate, onSelect }: DateListProps): ReactNode {
  if (dates.length === 0) {
    return (
      <div className="flex w-full shrink-0 flex-col items-center rounded-xl bg-surface p-6 md:w-64">
        <h2 className="mb-4 font-jakarta text-lg font-bold text-text-primary">Past Dates</h2>
        <CalendarDoodle className="h-20 w-20 text-accent-primary/50" />
        <p className="mt-4 text-center text-sm text-text-muted">No archived playlists yet</p>
        <p className="text-center text-xs text-text-secondary">Check back later!</p>
      </div>
    );
  }

  return (
    <div className="flex w-full shrink-0 flex-col overflow-hidden rounded-xl bg-surface p-4 md:w-64 md:p-6">
      <h2 className="mb-3 font-jakarta text-lg font-bold text-text-primary md:mb-4">Past Dates</h2>
      <div className="flex flex-row gap-2 overflow-x-auto pb-2 md:flex-col md:gap-1 md:overflow-y-auto md:pb-0">
        {dates.map((entry) => (
          <DateItem
            key={entry.date}
            entry={entry}
            isActive={selectedDate === entry.date}
            onSelect={onSelect}
          />
        ))}
      </div>
    </div>
  );
}

// ── Date Item ────────────────────────────────────────────────────────

interface DateItemProps {
  entry: HistoryDate;
  isActive: boolean;
  onSelect: (date: string) => void;
}

function DateItem({ entry, isActive, onSelect }: DateItemProps): ReactNode {
  const variant = isActive ? "active" : "inactive";
  return (
    <button
      type="button"
      onClick={() => onSelect(entry.date)}
      className={`flex shrink-0 cursor-pointer flex-col gap-0.5 rounded-lg px-3 py-2.5 text-left transition-colors duration-200 md:w-full ${dateItemVariants[variant]}`}
    >
      <span className="text-sm font-semibold text-text-primary">{entry.date}</span>
      <span className="text-xs-plus text-text-secondary">
        {entry.song_count} {entry.song_count === 1 ? "song" : "songs"}
        {entry.top_song_title ? ` · ${entry.top_song_title}` : ""}
      </span>
    </button>
  );
}

// ── Snapshot Panel ───────────────────────────────────────────────────

interface SnapshotPanelProps {
  date: string;
  isAdmin: boolean;
}

function SnapshotPanel({ date, isAdmin }: SnapshotPanelProps): ReactNode {
  const queryClient = useQueryClient();
  const { data: snapshot } = useSuspenseQuery({
    queryKey: ["history", "snapshot", date],
    queryFn: () => fetchHistorySnapshot({ data: { date } }),
    staleTime: Number.POSITIVE_INFINITY,
  });

  const { data: todayCount } = useQuery<TodayCount>({
    queryKey: ["songs", "today-count"],
    queryFn: () => getTodayCount(),
    staleTime: 30_000,
  });

  const currentLimit = todayCount?.limit ?? DAILY_SONG_LIMIT;
  const isAtLimit = currentLimit > 0 && (todayCount?.count ?? 0) >= currentLimit;

  const [addAllPending, setAddAllPending] = useState(false);
  const [addAllResult, setAddAllResult] = useState<string | null>(null);
  const [addAllError, setAddAllError] = useState<string | null>(null);

  async function handleAddAll(): Promise<void> {
    if (!snapshot || snapshot.songs.length === 0) return;
    setAddAllPending(true);
    setAddAllError(null);
    setAddAllResult(null);
    let added = 0;
    let skipped = 0;
    try {
      for (const song of snapshot.songs) {
        try {
          await addSong({
            data: { youtube_url: `https://youtube.com/watch?v=${song.youtube_id}` },
          });
          added++;
        } catch (err) {
          const msg = err instanceof Error ? err.message : "";
          if (msg.includes("already in today's queue")) {
            skipped++;
          } else {
            throw err;
          }
        }
      }
      await queryClient.invalidateQueries({ queryKey: ["songs", "today-count"] });
      const parts = [`Added ${added}`];
      if (skipped > 0) parts.push(`${skipped} already in queue`);
      setAddAllResult(parts.join(" · "));
      setTimeout(() => setAddAllResult(null), 3000);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to add all songs";
      setAddAllError(message);
    } finally {
      setAddAllPending(false);
    }
  }

  if (!snapshot) return null;

  return (
    <div className="flex flex-1 flex-col overflow-hidden rounded-xl bg-surface p-6">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="font-jakarta text-lg font-bold text-text-primary">{snapshot.date}</h2>
        <div className="flex items-center gap-3">
          {isAdmin && snapshot.songs.length > 0 && (
            <button
              type="button"
              onClick={handleAddAll}
              disabled={addAllPending}
              title="Add all songs to queue"
              className="flex items-center gap-1.5 rounded-lg bg-green-accent/10 px-2.5 py-1 text-xs font-medium text-green-accent transition-colors hover:bg-green-accent/20 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {addAllPending ? (
                <VinylDoodle className="h-3 w-3 text-accent-primary" />
              ) : addAllResult ? (
                <Check size={12} />
              ) : (
                <ListPlus size={12} />
              )}
              {addAllPending ? "Adding..." : addAllResult ? addAllResult : "Add All"}
            </button>
          )}
          <span className="text-sm-plus text-text-secondary">
            {snapshot.songs.length} {snapshot.songs.length === 1 ? "song" : "songs"}
          </span>
        </div>
      </div>
      {addAllError && <p className="mb-3 text-xs text-red-accent">{addAllError}</p>}
      {snapshot.songs.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center py-8">
          <MusicNoteDoodle className="h-16 w-16 text-accent-primary/50" />
          <p className="mt-4 text-center text-sm text-text-muted">
            No songs archived for this date
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-1.5 overflow-y-auto">
          {snapshot.songs.map((song) => (
            <SongRow key={song.youtube_id} song={song} isAtLimit={isAtLimit} />
          ))}
        </div>
      )}
    </div>
  );
}

// ── Song Row ─────────────────────────────────────────────────────────

interface SongRowProps {
  song: HistorySnapshot["songs"][number];
  isAtLimit: boolean;
}

const RANK_COLORS: Record<number, string> = {
  1: "text-green-accent",
  2: "text-text-secondary",
  3: "text-text-secondary",
};

function SongRow({ song, isAtLimit }: SongRowProps): ReactNode {
  const rankColor = RANK_COLORS[song.rank] ?? "text-text-muted";
  const [showSuccess, setShowSuccess] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: () =>
      addSong({ data: { youtube_url: `https://youtube.com/watch?v=${song.youtube_id}` } }),
    onSuccess: () => {
      setAddError(null);
      setShowSuccess(true);
      setTimeout(() => setShowSuccess(false), 2000);
    },
    onError: (err: unknown) => {
      const message = err instanceof Error ? err.message : "Failed to add song";
      setAddError(message);
    },
  });

  const isButtonDisabled = mutation.isPending || isAtLimit;

  return (
    <div className="flex flex-col rounded-lg bg-surface-elevated">
      <div className="flex items-center gap-3 px-4 py-2.5">
        <span className={`w-8 font-mono text-base font-bold ${rankColor}`}>#{song.rank}</span>
        {song.thumbnail_url ? (
          <img
            src={song.thumbnail_url}
            alt={song.title}
            className="h-10 w-10 rounded object-cover"
          />
        ) : (
          <div className="flex h-10 w-10 items-center justify-center rounded bg-surface-hover">
            <Music size={16} className="text-text-muted" />
          </div>
        )}
        <div className="flex flex-1 flex-col gap-0.5 overflow-hidden">
          <span className="truncate text-sm font-semibold text-text-primary">{song.title}</span>
          <span className="text-xs-plus text-text-secondary">Added by {song.added_by_name}</span>
        </div>
        <div className="flex flex-col items-end gap-0.5">
          <span className="font-mono text-sm font-bold text-text-primary">{song.vote_count}</span>
          <span className="text-xs-tight text-text-muted">
            {song.vote_count === 1 ? "vote" : "votes"}
          </span>
        </div>
        <button
          type="button"
          onClick={() => {
            setAddError(null);
            mutation.mutate();
          }}
          disabled={isButtonDisabled}
          title={isAtLimit ? "Daily limit reached" : "Add to queue"}
          className="ml-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-surface-hover text-text-secondary transition-colors hover:bg-white/10 hover:text-text-primary disabled:cursor-not-allowed disabled:opacity-40"
        >
          {mutation.isPending ? (
            <VinylDoodle className="h-3.5 w-3.5 text-accent-primary" />
          ) : showSuccess ? (
            <Check size={14} className="text-green-accent" />
          ) : (
            <Plus size={14} />
          )}
        </button>
      </div>
      {addError && <p className="px-4 pb-2.5 text-xs text-red-accent">{addError}</p>}
    </div>
  );
}

// ── Snapshot Panel Pending ───────────────────────────────────────────

function SnapshotPanelPending(): ReactNode {
  return (
    <div className="flex flex-1 items-center justify-center rounded-xl bg-surface">
      <p className="text-sm text-text-muted">Loading...</p>
    </div>
  );
}

// ── Empty Panel ──────────────────────────────────────────────────────

function EmptyPanel(): ReactNode {
  return (
    <div className="flex flex-1 flex-col items-center justify-center rounded-xl bg-surface py-8">
      <ClockDoodle className="h-24 w-24 text-accent-primary/50" />
      <p className="mt-4 text-sm text-text-muted">Select a date to view the archive</p>
      <p className="text-xs text-text-secondary">Journey through musical history</p>
    </div>
  );
}
