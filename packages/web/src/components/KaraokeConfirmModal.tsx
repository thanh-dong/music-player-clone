import type { ReactNode } from "react";
import { ModalOverlay } from "./ModalOverlay.js";

interface KaraokeConfirmModalProps {
  onConfirm: () => void;
  onCancel: () => void;
}

export function KaraokeConfirmModal({ onConfirm, onCancel }: KaraokeConfirmModalProps): ReactNode {
  return (
    <ModalOverlay onClose={onCancel} label="Start karaoke mode">
      <div className="flex flex-col gap-5 rounded-xl bg-surface-elevated p-6">
        <div className="flex flex-col gap-1.5">
          <span className="text-base font-semibold text-text-primary">Start karaoke mode?</span>
          <span className="text-sm-plus text-text-secondary">
            The audio stream will stop and the music video will be loaded. All users will be able to
            watch.
          </span>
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
            Start karaoke
          </button>
        </div>
      </div>
    </ModalOverlay>
  );
}
