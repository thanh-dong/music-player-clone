import { SmilePlus } from "lucide-react";
import type { ReactNode } from "react";
import { memo, useCallback, useRef, useState } from "react";
import { ReactionPicker } from "./ReactionPicker.js";

const QUICK_EMOJIS = ["🔥", "❤️", "😂", "👏", "🎵", "💯"];

interface QuickReactPopoverProps {
  songId: number;
  onToggleReaction: (songId: number, emoji: string) => void;
  isPending?: boolean;
}

export const QuickReactPopover = memo(function QuickReactPopover({
  songId,
  onToggleReaction,
  isPending = false,
}: QuickReactPopoverProps): ReactNode {
  const [pickerOpen, setPickerOpen] = useState(false);
  const moreButtonRef = useRef<HTMLButtonElement>(null);

  const handleQuickReact = useCallback(
    (emoji: string) => {
      if (isPending) return;
      onToggleReaction(songId, emoji);
    },
    [songId, onToggleReaction, isPending],
  );

  const handlePickerSelect = useCallback(
    (emoji: string) => {
      setPickerOpen(false);
      onToggleReaction(songId, emoji);
    },
    [songId, onToggleReaction],
  );

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: stopPropagation wrapper
    // biome-ignore lint/a11y/noStaticElementInteractions: stopPropagation wrapper
    <div
      className="absolute -top-8 right-0 z-[60] flex items-center gap-0.5 rounded-lg border border-border bg-surface-elevated px-1.5 py-1 shadow-lg"
      onClick={(e) => e.stopPropagation()}
    >
      {QUICK_EMOJIS.map((emoji) => (
        <button
          key={emoji}
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            handleQuickReact(emoji);
          }}
          disabled={isPending}
          className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-base transition-colors hover:bg-surface-hover disabled:cursor-not-allowed disabled:opacity-40"
          title={emoji}
        >
          {emoji}
        </button>
      ))}
      <div className="mx-0.5 h-4 w-px bg-border" />
      <div className="relative">
        <button
          ref={moreButtonRef}
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setPickerOpen((prev) => !prev);
          }}
          disabled={isPending}
          className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-text-muted transition-colors hover:bg-surface-hover hover:text-text-secondary disabled:cursor-not-allowed disabled:opacity-40"
          aria-label="More reactions"
          title="More reactions"
        >
          <SmilePlus size={16} />
        </button>
        {pickerOpen && (
          <ReactionPicker
            onSelect={handlePickerSelect}
            onClose={() => setPickerOpen(false)}
            anchorRef={moreButtonRef}
          />
        )}
      </div>
    </div>
  );
});
