import type { ReactNode } from "react";
import { ModalOverlay } from "./ModalOverlay.js";

interface DangerConfirmModalProps {
  label: string;
  title: string;
  description: string;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export function DangerConfirmModal({
  label,
  title,
  description,
  confirmLabel,
  onConfirm,
  onCancel,
}: DangerConfirmModalProps): ReactNode {
  return (
    <ModalOverlay onClose={onCancel} label={label}>
      <div className="flex flex-col gap-5 rounded-xl bg-surface-elevated p-6">
        <div className="flex flex-col gap-1.5">
          <span className="text-base font-semibold text-text-primary">{title}</span>
          <span className="text-sm-plus text-text-secondary">{description}</span>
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
            className="cursor-pointer rounded-lg bg-red-accent px-4 py-2 text-sm font-semibold text-text-primary transition-all duration-200 hover:brightness-110"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </ModalOverlay>
  );
}
