import type { ReactNode } from "react";
import { ModalOverlay } from "./ModalOverlay.js";

interface SwitchSongConfirmModalProps {
  songTitle: string;
  onConfirm: () => void;
  onCancel: () => void;
  message?: string;
  confirmLabel?: string;
}

export function SwitchSongConfirmModal({
  songTitle,
  onConfirm,
  onCancel,
  message,
  confirmLabel,
}: SwitchSongConfirmModalProps): ReactNode {
  return (
    <ModalOverlay onClose={onCancel} label="Switch song">
      <div className="flex flex-col gap-5 rounded-xl bg-surface-elevated p-6">
        <div className="flex flex-col gap-1.5">
          <span className="text-base font-semibold text-text-primary">
            {message ? songTitle : "Skip to this song?"}
          </span>
          <span className="text-sm-plus text-text-secondary">
            {message ?? (
              <>
                The current song will stop and{" "}
                <span className="font-semibold text-text-primary">{songTitle}</span> will start
                playing.
              </>
            )}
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
            {confirmLabel ?? "Switch Song"}
          </button>
        </div>
      </div>
    </ModalOverlay>
  );
}
