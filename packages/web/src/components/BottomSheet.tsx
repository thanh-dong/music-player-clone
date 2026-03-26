import FocusTrap from "focus-trap-react";
import { AnimatePresence, motion } from "framer-motion";
import type { MouseEvent, ReactNode } from "react";
import { useEffect } from "react";

interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
}

export function BottomSheet({ open, onClose, title, children }: BottomSheetProps): ReactNode {
  useEffect(() => {
    if (!open) return;
    function handleKeyDown(e: KeyboardEvent): void {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        // biome-ignore lint/a11y/useKeyWithClickEvents: keyboard handled via document-level Escape listener
        <div
          className="fixed inset-0 z-[70] flex items-end justify-center pb-(--spacing-bar-height)"
          role="dialog"
          aria-modal="true"
          aria-label={title}
          onClick={(e: MouseEvent<HTMLDivElement>) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          {/* Backdrop */}
          <motion.div
            className="absolute inset-0 bg-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
          />

          {/* Sheet */}
          <FocusTrap
            focusTrapOptions={{
              allowOutsideClick: true,
              initialFocus: false,
              fallbackFocus: "body",
            }}
          >
            <motion.div
              className="relative z-10 w-full max-w-lg rounded-2xl border border-border bg-surface"
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "100%" }}
              transition={{ type: "spring", damping: 30, stiffness: 300 }}
              onClick={(e: MouseEvent<HTMLDivElement>) => e.stopPropagation()}
            >
              {/* Drag handle */}
              <div className="flex justify-center pt-3 pb-1">
                <div className="h-1 w-10 rounded-full bg-border" />
              </div>

              {title && (
                <div className="flex items-center justify-between border-b border-border px-5 py-3">
                  <span className="text-sm font-semibold text-text-primary">{title}</span>
                  <button
                    type="button"
                    onClick={onClose}
                    className="text-text-muted hover:text-text-primary transition-colors"
                    aria-label="Close"
                  >
                    ✕
                  </button>
                </div>
              )}

              <div className="px-5 py-5">{children}</div>
            </motion.div>
          </FocusTrap>
        </div>
      )}
    </AnimatePresence>
  );
}
