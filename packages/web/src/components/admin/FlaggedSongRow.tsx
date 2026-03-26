import type { FlaggedSong } from "@music-player/shared";
import { CheckCircle, ChevronDown, ChevronUp, ExternalLink, Flag, Trash2 } from "lucide-react";
import type { ReactNode } from "react";
import { useState } from "react";
import { FlaggerList } from "./FlaggerList.js";

export interface FlaggedSongRowProps {
  song: FlaggedSong;
  isSelected: boolean;
  onToggleSelect: (songId: number) => void;
  onRemove: (songId: number) => void;
  onReinstate: (songId: number) => void;
  isPendingRemove: boolean;
  isPendingReinstate: boolean;
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export function FlaggedSongRow({
  song,
  isSelected,
  onToggleSelect,
  onRemove,
  onReinstate,
  isPendingRemove,
  isPendingReinstate,
}: FlaggedSongRowProps): ReactNode {
  const [expanded, setExpanded] = useState(false);
  const isPending = isPendingRemove || isPendingReinstate;

  const reasons = song.flag_reasons
    ? song.flag_reasons
        .split(",")
        .map((r) => r.trim())
        .filter(Boolean)
    : [];

  const youtubeUrl = `https://www.youtube.com/watch?v=${song.youtube_id}`;

  return (
    <div className="flex flex-col rounded-lg bg-surface-elevated">
      <div className="flex flex-wrap items-start gap-4 px-4 py-3">
        {/* Checkbox */}
        <input
          type="checkbox"
          checked={isSelected}
          onChange={() => onToggleSelect(song.id)}
          className="mt-1 h-4 w-4 shrink-0 accent-red-accent"
          aria-label={`Select ${song.title}`}
        />

        {/* Thumbnail with YouTube link */}
        <a
          href={youtubeUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="group relative hidden h-12 w-20 shrink-0 overflow-hidden rounded-md bg-surface-hover sm:block"
          aria-label={`Watch ${song.title} on YouTube`}
        >
          {song.thumbnail_url ? (
            <img src={song.thumbnail_url} alt={song.title} className="h-full w-full object-cover" />
          ) : null}
          <div className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 transition-opacity duration-200 group-hover:opacity-100">
            <ExternalLink size={14} className="text-white" />
          </div>
        </a>

        {/* Info */}
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex min-w-0 items-center gap-2">
            <span className="truncate text-sm font-semibold text-text-primary">{song.title}</span>
            {song.status === "suspended" ? (
              <span className="shrink-0 rounded-full bg-red-accent/15 px-2 py-0.5 text-xs-plus font-semibold text-red-accent">
                Suspended
              </span>
            ) : (
              <span className="shrink-0 rounded-full bg-amber-accent/15 px-2 py-0.5 text-xs-plus font-semibold text-amber-accent">
                Watching
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-text-muted">
            <span>Added by @{song.added_by_name}</span>
            <span>·</span>
            <span className="flex items-center gap-1 text-red-accent">
              <Flag size={11} />
              {song.flag_count} flag{song.flag_count !== 1 ? "s" : ""}
            </span>
            <span>·</span>
            <span>{formatDate(song.created_at)}</span>
          </div>
          {reasons.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {reasons.slice(0, 3).map((reason, i) => (
                <span
                  // biome-ignore lint/suspicious/noArrayIndexKey: static list
                  key={i}
                  className="rounded-full bg-red-accent/10 px-2 py-0.5 text-xs-plus text-red-accent"
                >
                  {reason}
                </span>
              ))}
              {reasons.length > 3 && (
                <span className="rounded-full bg-surface px-2 py-0.5 text-xs-plus text-text-muted">
                  +{reasons.length - 3} more
                </span>
              )}
            </div>
          )}
        </div>

        {/* Actions */}
        <div
          data-demo-target="flagged-song-actions"
          className="flex shrink-0 flex-wrap items-center gap-2"
        >
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="flex cursor-pointer items-center gap-1 rounded-lg bg-surface px-2 py-1.5 text-xs text-text-secondary hover:text-text-primary"
            aria-label={expanded ? "Hide flaggers" : "Show flaggers"}
          >
            {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            {expanded ? "Hide" : "Flaggers"}
          </button>
          <button
            type="button"
            onClick={() => onReinstate(song.id)}
            disabled={isPending}
            className="flex cursor-pointer items-center gap-1.5 rounded-lg bg-green-accent/10 px-3 py-2 text-xs font-semibold text-green-accent hover:bg-green-accent/20 disabled:opacity-50"
          >
            <CheckCircle size={14} />
            {isPendingReinstate ? "Reinstating..." : "Reinstate"}
          </button>
          <button
            type="button"
            onClick={() => onRemove(song.id)}
            disabled={isPending}
            className="flex cursor-pointer items-center gap-1.5 rounded-lg bg-red-accent/10 px-3 py-2 text-xs font-semibold text-red-accent hover:bg-red-accent/20 disabled:opacity-50"
          >
            <Trash2 size={14} />
            {isPendingRemove ? "Removing..." : "Remove Permanently"}
          </button>
        </div>
      </div>

      {/* Expanded flagger list */}
      {expanded && <FlaggerList songId={song.id} />}
    </div>
  );
}
