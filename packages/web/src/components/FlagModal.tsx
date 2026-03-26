import { type ReactNode, useState } from "react";
import { requestMuteUntilNextSong } from "../lib/mute-until-next-event.js";
import { WarningDoodle } from "./doodles/index.js";
import { ModalOverlay } from "./ModalOverlay.js";

interface FlagModalProps {
  onConfirm: (reason?: string) => void;
  onCancel: () => void;
}

export function FlagModal({ onConfirm, onCancel }: FlagModalProps): ReactNode {
  const [reason, setReason] = useState("");

  return (
    <ModalOverlay onClose={onCancel} label="Flag song">
      <div
        data-demo-target="flag-modal"
        className="flex flex-col gap-5 rounded-xl bg-surface-elevated p-6"
      >
        <div className="flex flex-col items-center gap-3">
          <WarningDoodle className="h-16 w-16 text-accent-primary/70" />
          <div className="flex flex-col gap-1 text-center">
            <span className="text-base font-semibold text-text-primary">Flag this song?</span>
            <span className="text-sm-plus text-text-secondary">
              Flag songs you find inappropriate. This also mutes playback until the next song.
            </span>
          </div>
        </div>
        <textarea
          data-demo-target="flag-modal-reason"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Reason (optional)"
          rows={3}
          maxLength={500}
          className="resize-none rounded-lg bg-surface px-3 py-2 text-sm-plus text-text-primary placeholder-text-muted outline-none"
        />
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
            data-demo-target="flag-modal-confirm"
            onClick={() => {
              onConfirm(reason.trim() || undefined);
              requestMuteUntilNextSong();
            }}
            className="cursor-pointer rounded-lg bg-red-accent px-4 py-2 text-sm font-semibold text-text-primary transition-all duration-200 hover:brightness-110"
          >
            Flag Song
          </button>
        </div>
      </div>
    </ModalOverlay>
  );
}
