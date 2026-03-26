import { Flag } from "lucide-react";
import { type ReactNode, useState } from "react";
import { FlagModal } from "./FlagModal.js";
import { UnflagModal } from "./UnflagModal.js";

interface FlagButtonProps {
  songId: number;
  isOwnSong: boolean;
  userFlagged: boolean;
  onFlag: (songId: number, reason?: string) => void;
  onUnflag: (songId: number) => void;
}

const flagIconVariants: Record<"default" | "flagged", string> = {
  default: "text-yellow-accent hover:bg-yellow-accent/10 transition-colors duration-200",
  flagged:
    "text-red-accent hover:bg-red-accent/10 hover:text-text-muted transition-colors duration-200",
};

export function FlagButton({
  songId,
  isOwnSong,
  userFlagged,
  onFlag,
  onUnflag,
}: FlagButtonProps): ReactNode {
  const [showModal, setShowModal] = useState(false);

  if (isOwnSong) {
    return (
      <button
        type="button"
        disabled
        className="flex cursor-not-allowed items-center justify-center rounded p-2 text-text-muted opacity-30"
        aria-label="Cannot flag your own song"
      >
        <Flag size={14} strokeWidth={2} />
      </button>
    );
  }

  const handleFlagConfirm = (reason?: string): void => {
    setShowModal(false);
    onFlag(songId, reason);
  };

  const handleUnflagConfirm = (): void => {
    setShowModal(false);
    onUnflag(songId);
  };

  const variant = userFlagged ? "flagged" : "default";

  return (
    <>
      <button
        type="button"
        data-demo-target="flag-button"
        onClick={() => setShowModal(true)}
        className={`flex h-7 w-7 cursor-pointer items-center justify-center rounded-md ${flagIconVariants[variant]}`}
        aria-label={userFlagged ? "Remove flag from song" : "Flag song as inappropriate"}
      >
        <Flag size={14} strokeWidth={2} />
      </button>
      {showModal && !userFlagged && (
        <FlagModal onConfirm={handleFlagConfirm} onCancel={() => setShowModal(false)} />
      )}
      {showModal && userFlagged && (
        <UnflagModal onConfirm={handleUnflagConfirm} onCancel={() => setShowModal(false)} />
      )}
    </>
  );
}
