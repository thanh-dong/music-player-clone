import type { ReactNode } from "react";
import { ThumbsUpDoodle } from "./doodles/index.js";
import { ModalOverlay } from "./ModalOverlay.js";

interface UnflagModalProps {
  onConfirm: () => void;
  onCancel: () => void;
}

export function UnflagModal({ onConfirm, onCancel }: UnflagModalProps): ReactNode {
  return (
    <ModalOverlay onClose={onCancel} label="Remove flag">
      <div className="flex flex-col gap-5 rounded-xl bg-surface-elevated p-6">
        <div className="flex flex-col items-center gap-3">
          <ThumbsUpDoodle className="h-16 w-16 text-accent-primary/70" />
          <div className="flex flex-col gap-1 text-center">
            <span className="text-base font-semibold text-text-primary">Remove your flag?</span>
            <span className="text-sm-plus text-text-secondary">
              Your flag will be removed from this song.
            </span>
          </div>
        </div>
        <div className="flex justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="cursor-pointer rounded-lg bg-surface-hover px-4 py-2 text-sm text-text-primary transition-all duration-200 hover:brightness-125"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="cursor-pointer rounded-lg bg-red-accent px-4 py-2 text-sm font-semibold text-text-primary transition-all duration-200 hover:brightness-110"
          >
            Remove Flag
          </button>
        </div>
      </div>
    </ModalOverlay>
  );
}
