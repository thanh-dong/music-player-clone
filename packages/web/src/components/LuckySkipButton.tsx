import { WEEKLY_SKIP_LIMIT } from "@music-player/shared";
import { Zap } from "lucide-react";
import type { ReactNode } from "react";
import { useState } from "react";
import { SkipModal } from "./SkipModal.js";

interface LuckySkipButtonProps {
  songId: number;
  skipUsed: boolean;
  onSkip: (songId: number) => void;
  isPending: boolean;
}

export function LuckySkipButton({
  songId,
  skipUsed,
  onSkip,
  isPending,
}: LuckySkipButtonProps): ReactNode {
  const [showModal, setShowModal] = useState(false);

  if (skipUsed) {
    return (
      <button
        type="button"
        disabled
        className="w-full cursor-not-allowed rounded-lg bg-surface-elevated px-4 py-2.5 text-sm text-text-muted"
      >
        Skip used this week
      </button>
    );
  }

  const handleConfirm = (): void => {
    setShowModal(false);
    onSkip(songId);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setShowModal(true)}
        disabled={isPending}
        className="w-full cursor-pointer rounded-lg bg-surface-elevated px-4 py-2.5 text-sm font-semibold text-orange-accent transition-colors duration-200 hover:bg-surface-hover disabled:cursor-not-allowed disabled:opacity-50 flex items-center gap-2"
      >
        <Zap size={16} /> Lucky Skip ({WEEKLY_SKIP_LIMIT} remaining this week)
      </button>
      {showModal && <SkipModal onConfirm={handleConfirm} onCancel={() => setShowModal(false)} />}
    </>
  );
}
