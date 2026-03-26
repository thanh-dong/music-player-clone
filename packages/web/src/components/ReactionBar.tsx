import type { ReactionGroup } from "@music-player/shared";
import type { ReactNode } from "react";
import { memo, useCallback } from "react";

const sizeVariants: Record<"compact" | "normal", { badge: string; text: string }> = {
  compact: {
    badge: "px-1.5 py-0.5 gap-1 text-xs",
    text: "text-xs",
  },
  normal: {
    badge: "px-2 py-1 gap-1.5 text-sm",
    text: "text-sm",
  },
};

interface ReactionBarProps {
  songId: number;
  reactions: ReactionGroup[];
  currentUserId: string | null;
  onToggleReaction: (songId: number, emoji: string) => void;
  isPending?: boolean;
  size?: "compact" | "normal";
  wrap?: boolean;
}

export const ReactionBar = memo(function ReactionBar({
  songId,
  reactions,
  currentUserId,
  onToggleReaction,
  isPending = false,
  size = "normal",
  wrap = true,
}: ReactionBarProps): ReactNode {
  const styles = sizeVariants[size];

  const handleBadgeClick = useCallback(
    (emoji: string) => {
      if (isPending) return;
      onToggleReaction(songId, emoji);
    },
    [songId, onToggleReaction, isPending],
  );

  if (reactions.length === 0) return null;

  return (
    <div className={`flex items-center gap-1 ${wrap ? "flex-wrap" : "flex-nowrap"}`}>
      {reactions.map((group) => {
        const isUserReacted = currentUserId ? group.user_ids.includes(currentUserId) : false;
        return (
          <button
            key={group.emoji}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleBadgeClick(group.emoji);
            }}
            disabled={isPending || !currentUserId}
            className={`flex shrink-0 cursor-pointer items-center rounded-full border transition-all active:scale-90 disabled:cursor-not-allowed disabled:opacity-40 ${styles.badge} ${
              isUserReacted
                ? "border-accent-primary/50 bg-accent-soft text-accent-primary"
                : "border-border bg-surface-elevated text-text-secondary hover:bg-surface-hover"
            }`}
            title={`${group.emoji} ${group.count}`}
          >
            <span>{group.emoji}</span>
            <span className={`font-mono font-semibold ${styles.text}`}>{group.count}</span>
          </button>
        );
      })}
    </div>
  );
});
