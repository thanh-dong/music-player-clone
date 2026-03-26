import type { ReactNode } from "react";
import { VinylDoodle } from "./doodles/index.js";
import { ModalOverlay } from "./ModalOverlay.js";

interface ReplayConfirmModalProps {
  songTitle: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ReplayConfirmModal({
  songTitle,
  onConfirm,
  onCancel,
}: ReplayConfirmModalProps): ReactNode {
  return (
    <ModalOverlay onClose={onCancel} label="Replay current song">
      <div className="flex flex-col gap-5 rounded-xl bg-surface-elevated p-6">
        <div className="flex flex-col items-center gap-3">
          <VinylDoodle className="h-16 w-16 text-accent-primary/70" />
          <div className="flex flex-col gap-1.5 text-center">
            <span className="text-base font-semibold text-text-primary">
              Replay from beginning?
            </span>
            <span className="text-sm-plus text-text-secondary">
              <span className="font-semibold text-text-primary">{songTitle}</span> is already
              playing.
            </span>
          </div>
        </div>
        <div className="flex justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="cursor-pointer rounded-lg bg-surface-elevated px-4 py-2 text-sm text-text-primary transition-colors duration-200 hover:bg-surface-hover"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="cursor-pointer rounded-lg bg-green-accent px-4 py-2 text-sm font-semibold text-page-bg transition-all duration-200 hover:brightness-110"
          >
            Replay Song
          </button>
        </div>
      </div>
    </ModalOverlay>
  );
}
