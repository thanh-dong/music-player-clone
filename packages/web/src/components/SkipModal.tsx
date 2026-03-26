import type { ReactNode } from "react";
import { StarDoodle } from "./doodles/index.js";
import { ModalOverlay } from "./ModalOverlay.js";

interface SkipModalProps {
  onConfirm: () => void;
  onCancel: () => void;
}

export function SkipModal({ onConfirm, onCancel }: SkipModalProps): ReactNode {
  return (
    <ModalOverlay onClose={onCancel} label="Skip song">
      <div className="flex flex-col gap-5 rounded-xl bg-surface-elevated p-6">
        <div className="flex flex-col items-center gap-3">
          <StarDoodle className="h-16 w-16 text-accent-primary/70" />
          <div className="flex flex-col gap-1 text-center">
            <span className="text-base font-semibold text-text-primary">Use your Lucky Skip?</span>
            <span className="text-sm-plus text-text-secondary">
              This will move the current song to the end of the queue.
            </span>
            <span className="mt-1 text-sm-plus text-text-muted">
              You won&apos;t get another skip until next Monday.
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
            className="cursor-pointer rounded-lg bg-orange-accent px-4 py-2 text-sm font-semibold text-text-primary transition-all duration-200 hover:brightness-110"
          >
            Skip Song
          </button>
        </div>
      </div>
    </ModalOverlay>
  );
}
