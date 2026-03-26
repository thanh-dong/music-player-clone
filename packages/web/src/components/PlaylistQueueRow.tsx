import type { PlaylistSong, ReactionGroup, UserPlaylist } from "@music-player/shared";
import { motion } from "framer-motion";
import { ChevronDown, ChevronUp, Disc3, GripVertical, Trash2 } from "lucide-react";
import type { ReactNode } from "react";
import { memo, useEffect, useRef, useState } from "react";
import { formatDuration } from "../lib/format.js";
import { youtubeThumbnail } from "../lib/youtube.js";
import { VinylDoodle } from "./doodles/index.js";
import { QuickReactPopover } from "./QuickReactPopover.js";
import { ReactionBar } from "./ReactionBar.js";
import { ScheduleMuteButton } from "./ScheduleMuteButton.js";
import { SongActionMenu } from "./SongActionMenu.js";

const rankVariants: Record<"playing" | "top" | "normal", string> = {
  playing: "text-accent-primary",
  top: "text-accent-primary",
  normal: "text-text-secondary",
};

export interface PlaylistQueueRowProps {
  song: PlaylistSong;
  rank: number;
  isOwnSong: boolean;
  userVoted: boolean;
  userDownvoted: boolean;
  isAdmin: boolean;
  userFlagged: boolean;
  isPlayPending: boolean;
  isVotePending: boolean;
  isNowPlaying: boolean;
  isReorderMode?: boolean;
  isMuteScheduled: boolean;
  onPlay?: (song: PlaylistSong) => void;
  onVote: (songId: number) => void;
  onDownvote: (songId: number) => void;
  onToggleMuteSchedule: (songId: number) => void;
  onFlag: (songId: number, reason?: string) => void;
  onUnflag: (songId: number) => void;
  onRemove?: (songId: number) => void;
  onRequestRemove?: (song: PlaylistSong) => void;
  onBlock?: (youtubeId: string, title: string) => void;
  playlists?: UserPlaylist[];
  onSaveToPlaylist?: (playlistId: number, youtubeId: string) => void;
  onCreatePlaylistAndSave?: (name: string, youtubeId: string) => void;
  isCreatingPlaylist?: boolean;
  reactions: ReactionGroup[];
  currentUserId: string | null;
  onToggleReaction: (songId: number, emoji: string) => void;
  isReactionPending?: boolean;
}

function reactionsEqual(a: ReactionGroup[], b: ReactionGroup[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i].emoji !== b[i].emoji || a[i].count !== b[i].count) return false;
  }
  return true;
}

function propsAreEqual(prev: PlaylistQueueRowProps, next: PlaylistQueueRowProps): boolean {
  // Fast-path: same song object means nothing changed
  if (prev.song === next.song && prev.reactions === next.reactions) {
    return (
      prev.rank === next.rank &&
      prev.isOwnSong === next.isOwnSong &&
      prev.userVoted === next.userVoted &&
      prev.userDownvoted === next.userDownvoted &&
      prev.isAdmin === next.isAdmin &&
      prev.userFlagged === next.userFlagged &&
      prev.isPlayPending === next.isPlayPending &&
      prev.isVotePending === next.isVotePending &&
      prev.isNowPlaying === next.isNowPlaying &&
      prev.isReorderMode === next.isReorderMode &&
      prev.isMuteScheduled === next.isMuteScheduled &&
      prev.isReactionPending === next.isReactionPending &&
      prev.isCreatingPlaylist === next.isCreatingPlaylist &&
      prev.currentUserId === next.currentUserId &&
      prev.onPlay === next.onPlay &&
      prev.onVote === next.onVote &&
      prev.onDownvote === next.onDownvote &&
      prev.onToggleMuteSchedule === next.onToggleMuteSchedule &&
      prev.onFlag === next.onFlag &&
      prev.onUnflag === next.onUnflag &&
      prev.onRemove === next.onRemove &&
      prev.onRequestRemove === next.onRequestRemove &&
      prev.onBlock === next.onBlock &&
      prev.playlists === next.playlists &&
      prev.onSaveToPlaylist === next.onSaveToPlaylist &&
      prev.onCreatePlaylistAndSave === next.onCreatePlaylistAndSave &&
      prev.onToggleReaction === next.onToggleReaction
    );
  }

  // Compare song by identity fields that affect rendering
  const ps = prev.song;
  const ns = next.song;
  if (
    ps.id !== ns.id ||
    ps.title !== ns.title ||
    ps.vote_count !== ns.vote_count ||
    ps.played !== ns.played ||
    ps.thumbnail_url !== ns.thumbnail_url ||
    ps.added_by_name !== ns.added_by_name ||
    ps.duration_seconds !== ns.duration_seconds ||
    ps.youtube_id !== ns.youtube_id
  ) {
    return false;
  }

  // Deep-compare reactions by content (emoji + count) instead of reference
  if (!reactionsEqual(prev.reactions, next.reactions)) return false;

  return (
    prev.rank === next.rank &&
    prev.isOwnSong === next.isOwnSong &&
    prev.userVoted === next.userVoted &&
    prev.userDownvoted === next.userDownvoted &&
    prev.isAdmin === next.isAdmin &&
    prev.userFlagged === next.userFlagged &&
    prev.isPlayPending === next.isPlayPending &&
    prev.isVotePending === next.isVotePending &&
    prev.isNowPlaying === next.isNowPlaying &&
    prev.isReorderMode === next.isReorderMode &&
    prev.isMuteScheduled === next.isMuteScheduled &&
    prev.isReactionPending === next.isReactionPending &&
    prev.isCreatingPlaylist === next.isCreatingPlaylist &&
    prev.currentUserId === next.currentUserId &&
    prev.onPlay === next.onPlay &&
    prev.onVote === next.onVote &&
    prev.onDownvote === next.onDownvote &&
    prev.onToggleMuteSchedule === next.onToggleMuteSchedule &&
    prev.onFlag === next.onFlag &&
    prev.onUnflag === next.onUnflag &&
    prev.onRemove === next.onRemove &&
    prev.onRequestRemove === next.onRequestRemove &&
    prev.onBlock === next.onBlock &&
    prev.playlists === next.playlists &&
    prev.onSaveToPlaylist === next.onSaveToPlaylist &&
    prev.onCreatePlaylistAndSave === next.onCreatePlaylistAndSave &&
    prev.onToggleReaction === next.onToggleReaction
  );
}

export const PlaylistQueueRow = memo(function PlaylistQueueRow({
  song,
  rank,
  isOwnSong,
  userVoted,
  userDownvoted,
  isAdmin,
  userFlagged,
  isPlayPending,
  isVotePending,
  isNowPlaying,
  isReorderMode = false,
  isMuteScheduled,
  onPlay,
  onVote,
  onDownvote,
  onToggleMuteSchedule,
  onFlag,
  onUnflag,
  onRemove,
  onRequestRemove,
  onBlock,
  playlists,
  onSaveToPlaylist,
  onCreatePlaylistAndSave,
  isCreatingPlaylist,
  reactions,
  currentUserId,
  onToggleReaction,
  isReactionPending = false,
}: PlaylistQueueRowProps): ReactNode {
  const canRemove = isAdmin || isOwnSong;
  const [menuOpen, setMenuOpen] = useState(false);
  const [voteAnimating, setVoteAnimating] = useState(false);
  const [downvoteAnimating, setDownvoteAnimating] = useState(false);
  const voteAnimationTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const downvoteAnimationTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const rankStyle = isNowPlaying ? "playing" : rank <= 3 ? "top" : "normal";
  const thumbnail = song.thumbnail_url ?? youtubeThumbnail(song.youtube_id);
  const voteDisabled = isOwnSong || isVotePending;

  useEffect(() => {
    return () => {
      if (voteAnimationTimeoutRef.current) {
        clearTimeout(voteAnimationTimeoutRef.current);
      }
      if (downvoteAnimationTimeoutRef.current) {
        clearTimeout(downvoteAnimationTimeoutRef.current);
      }
    };
  }, []);

  function handleVote(): void {
    if (voteDisabled) return;
    if (voteAnimationTimeoutRef.current) {
      clearTimeout(voteAnimationTimeoutRef.current);
    }
    setVoteAnimating(true);
    onVote(song.id);
    voteAnimationTimeoutRef.current = setTimeout(() => {
      setVoteAnimating(false);
      voteAnimationTimeoutRef.current = null;
    }, 300);
  }

  function handleDownvote(): void {
    if (voteDisabled) return;
    if (downvoteAnimationTimeoutRef.current) {
      clearTimeout(downvoteAnimationTimeoutRef.current);
    }
    setDownvoteAnimating(true);
    onDownvote(song.id);
    downvoteAnimationTimeoutRef.current = setTimeout(() => {
      setDownvoteAnimating(false);
      downvoteAnimationTimeoutRef.current = null;
    }, 300);
  }

  function handleRowClick(): void {
    if (isReorderMode) return;
    if (onPlay && !isPlayPending) {
      onPlay(song);
    }
  }

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: role is conditionally set for admin play
    <div
      role={onPlay ? "button" : undefined}
      tabIndex={onPlay ? 0 : undefined}
      onClick={handleRowClick}
      onKeyDown={onPlay ? (e) => e.key === "Enter" && handleRowClick() : undefined}
      className={`group/row relative flex w-full items-center gap-2.5 rounded-md px-3 py-2 transition-colors hover:bg-surface-elevated ${onPlay ? "cursor-pointer" : ""} ${isNowPlaying ? "border-l-2 border-accent-primary bg-accent-soft/50" : isOwnSong ? "border-l-2 border-blue-accent bg-blue-accent/5" : ""} ${menuOpen ? "bg-surface-elevated" : ""}`}
    >
      {/* Quick react popover on hover — CSS-only visibility to avoid re-renders */}
      {currentUserId && !isReorderMode && (
        <div className="pointer-events-none opacity-0 group-hover/row:pointer-events-auto group-hover/row:opacity-100">
          <QuickReactPopover
            songId={song.id}
            onToggleReaction={onToggleReaction}
            isPending={isReactionPending}
          />
        </div>
      )}

      {isReorderMode && (
        <GripVertical
          size={14}
          className="shrink-0 cursor-grab text-text-muted active:cursor-grabbing"
        />
      )}
      <span className={`w-6 font-mono text-xs font-semibold ${rankVariants[rankStyle]}`}>
        {isPlayPending ? (
          <VinylDoodle className="h-4 w-4 text-accent-primary" />
        ) : isNowPlaying ? (
          <Disc3 size={14} className="animate-spin text-accent-primary" />
        ) : (
          rank
        )}
      </span>
      <img
        src={thumbnail}
        alt={song.title}
        loading="lazy"
        decoding="async"
        className="h-9 w-9 shrink-0 rounded-md object-cover"
      />
      <div className="flex flex-1 flex-col gap-0.5 overflow-hidden">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="min-w-0 flex-1 truncate text-xs font-semibold text-text-primary">
            {song.title}
          </span>
          {isNowPlaying && (
            <span className="shrink-0 rounded-full bg-accent-soft px-2 py-0.5 text-2xs font-bold tracking-[0.5px] text-accent-primary">
              NOW PLAYING
            </span>
          )}
          {song.played && !isNowPlaying && (
            <span className="shrink-0 rounded-full bg-surface-hover px-2 py-0.5 text-2xs font-bold tracking-[0.5px] text-text-muted">
              PLAYED
            </span>
          )}
          {!song.played && !isNowPlaying && (
            <span className="shrink-0 rounded-full bg-accent-soft px-2 py-0.5 text-2xs font-bold tracking-[0.5px] text-accent-primary">
              QUEUED
            </span>
          )}
        </div>
      </div>
      {/* Reaction badges */}
      <div className="hidden max-w-44 shrink-0 sm:block">
        <ReactionBar
          songId={song.id}
          reactions={reactions}
          currentUserId={currentUserId}
          onToggleReaction={onToggleReaction}
          isPending={isReactionPending}
          size="compact"
          wrap={true}
        />
      </div>
      <span className="hidden w-20 truncate text-xs-plus text-text-secondary sm:block">
        @{song.added_by_name}
      </span>
      <span className="hidden w-15 font-mono text-xs-plus text-text-muted sm:block">
        {formatDuration(song.duration_seconds)}
      </span>
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: stopPropagation wrapper, parent handles keyboard */}
      {/* biome-ignore lint/a11y/noStaticElementInteractions: stopPropagation wrapper */}
      <div
        className={`flex w-24 items-center justify-end gap-1 ${isReorderMode ? "pointer-events-none opacity-40" : ""}`}
        onClick={(e) => e.stopPropagation()}
      >
        <motion.button
          data-demo-target={`vote-button-${rank}`}
          type="button"
          onClick={handleVote}
          disabled={voteDisabled}
          animate={voteAnimating ? { scale: [1, 1.25, 1] } : { scale: 1 }}
          transition={{ duration: 0.3 }}
          className={
            isNowPlaying
              ? "flex items-center gap-1 rounded-full bg-surface-elevated px-2 py-1.5 opacity-0 pointer-events-none"
              : voteDisabled
                ? "flex cursor-not-allowed items-center gap-1 rounded-full px-2 py-1.5 opacity-40 bg-surface-elevated"
                : userVoted
                  ? "flex cursor-pointer items-center gap-1 rounded-full bg-accent-primary px-2 py-1.5 transition-colors hover:opacity-90"
                  : "flex cursor-pointer items-center gap-1 rounded-full bg-surface-elevated px-2 py-1.5 transition-colors hover:bg-border"
          }
        >
          <ChevronUp
            size={14}
            className={userVoted && !voteDisabled ? "text-page-bg" : "text-accent-primary"}
            strokeWidth={2.5}
          />
        </motion.button>
        <span className="min-w-5 text-center font-mono text-xs-plus font-semibold text-text-primary">
          {song.vote_count}
        </span>
        <motion.button
          type="button"
          onClick={handleDownvote}
          disabled={voteDisabled}
          animate={downvoteAnimating ? { scale: [1, 1.25, 1] } : { scale: 1 }}
          transition={{ duration: 0.3 }}
          className={
            isNowPlaying
              ? "flex items-center gap-1 rounded-full bg-surface-elevated px-2 py-1.5 opacity-0 pointer-events-none"
              : voteDisabled
                ? "flex cursor-not-allowed items-center gap-1 rounded-full px-2 py-1.5 opacity-40 bg-surface-elevated"
                : userDownvoted
                  ? "flex cursor-pointer items-center gap-1 rounded-full bg-red-accent px-2 py-1.5 transition-colors hover:opacity-90"
                  : "flex cursor-pointer items-center gap-1 rounded-full bg-surface-elevated px-2 py-1.5 transition-colors hover:bg-border"
          }
        >
          <ChevronDown
            size={14}
            className={userDownvoted && !voteDisabled ? "text-page-bg" : "text-red-accent"}
            strokeWidth={2.5}
          />
        </motion.button>
      </div>
      {!isReorderMode && (
        // biome-ignore lint/a11y/useKeyWithClickEvents: stopPropagation wrapper, parent handles keyboard
        // biome-ignore lint/a11y/noStaticElementInteractions: stopPropagation wrapper
        <div className="flex shrink-0 items-center gap-1" onClick={(e) => e.stopPropagation()}>
          {onRequestRemove && (
            <button
              type="button"
              onClick={canRemove ? () => onRequestRemove(song) : undefined}
              disabled={!canRemove}
              className={`hidden h-7 w-7 items-center justify-center rounded-md transition-colors sm:flex ${canRemove ? "cursor-pointer text-red-accent hover:bg-red-accent/10" : "cursor-not-allowed text-text-muted opacity-40"}`}
              aria-label="Remove song"
              title={canRemove ? "Remove song" : "Only the song owner can remove this"}
            >
              <Trash2 size={14} />
            </button>
          )}
          <ScheduleMuteButton
            songId={song.id}
            isScheduled={isMuteScheduled}
            disabled={userFlagged}
            onToggle={onToggleMuteSchedule}
          />
          <SongActionMenu
            songId={song.id}
            songYoutubeId={song.youtube_id}
            songTitle={song.title}
            isAdmin={isAdmin}
            isOwnSong={isOwnSong}
            userFlagged={userFlagged}
            onFlag={onFlag}
            onUnflag={onUnflag}
            onRemove={onRemove}
            onBlock={onBlock}
            playlists={playlists}
            onSaveToPlaylist={onSaveToPlaylist}
            onCreatePlaylistAndSave={onCreatePlaylistAndSave}
            isCreatingPlaylist={isCreatingPlaylist}
            onOpenChange={setMenuOpen}
            hideRemoveOnDesktop={Boolean(onRequestRemove && canRemove)}
          />
        </div>
      )}
    </div>
  );
}, propsAreEqual);
