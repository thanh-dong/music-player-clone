import { BellOff } from "lucide-react";
import type { ReactNode } from "react";

interface ScheduleMuteButtonProps {
  songId: number;
  isScheduled: boolean;
  disabled?: boolean;
  onToggle: (songId: number) => void;
}

export function ScheduleMuteButton({
  songId,
  isScheduled,
  disabled = false,
  onToggle,
}: ScheduleMuteButtonProps): ReactNode {
  const label = disabled
    ? "Cannot schedule mute for flagged song"
    : isScheduled
      ? "Cancel mute for this song"
      : "Mute when this song plays";

  return (
    <button
      type="button"
      onClick={() => onToggle(songId)}
      disabled={disabled}
      className={`flex h-7 w-7 cursor-pointer items-center justify-center rounded-md transition-colors duration-200 ${
        disabled
          ? "cursor-not-allowed text-text-muted opacity-35"
          : isScheduled
            ? "bg-yellow-accent/15 text-yellow-accent hover:bg-yellow-accent/20"
            : "text-text-muted hover:bg-surface-hover hover:text-yellow-accent"
      }`}
      aria-label={label}
      title={label}
    >
      <BellOff size={14} strokeWidth={2} />
    </button>
  );
}
