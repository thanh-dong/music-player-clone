import { X } from "lucide-react";
import type { ReactNode } from "react";
import { useEffect, useState } from "react";

interface MutationErrorBannerProps {
  message: string | null;
  onDismiss: () => void;
}

const AUTO_DISMISS_MS = 5000;

export function MutationErrorBanner({
  message,
  onDismiss,
}: Readonly<MutationErrorBannerProps>): ReactNode {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (message) {
      setVisible(true);
      const timer = setTimeout(() => {
        setVisible(false);
        onDismiss();
      }, AUTO_DISMISS_MS);
      return () => clearTimeout(timer);
    }
    setVisible(false);
  }, [message, onDismiss]);

  if (!visible || !message) return null;

  return (
    <div className="flex items-center gap-2 rounded-lg bg-red-accent/10 px-3 py-2 text-sm text-red-accent">
      <span className="flex-1">{message}</span>
      <button
        type="button"
        onClick={onDismiss}
        className="shrink-0 cursor-pointer rounded p-0.5 transition-colors hover:bg-red-accent/20"
        aria-label="Dismiss error"
      >
        <X size={14} />
      </button>
    </div>
  );
}
