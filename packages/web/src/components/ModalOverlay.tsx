import FocusTrap from "focus-trap-react";
import type { MouseEvent, ReactNode } from "react";
import { useEffect } from "react";
import { createPortal } from "react-dom";

interface ModalOverlayProps {
  children: ReactNode;
  onClose: () => void;
  label?: string;
}

export function ModalOverlay({ children, onClose, label }: ModalOverlayProps): ReactNode {
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent): void {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  function handleBackdropClick(e: MouseEvent<HTMLDivElement>): void {
    if (e.target === e.currentTarget) onClose();
  }

  return createPortal(
    // biome-ignore lint/a11y/useKeyWithClickEvents: keyboard handling via document-level useEffect for reliable Escape key
    <div
      className="fixed inset-0 z-60 flex items-center justify-center bg-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={label}
      onClick={handleBackdropClick}
    >
      <FocusTrap
        focusTrapOptions={{
          allowOutsideClick: true,
          initialFocus: false,
          fallbackFocus: "body",
        }}
      >
        {/* biome-ignore lint/a11y/noStaticElementInteractions: stopPropagation prevents backdrop close when clicking modal content */}
        {/* biome-ignore lint/a11y/useKeyWithClickEvents: keyboard handling via document-level useEffect */}
        <div
          className="mx-4 w-full max-w-md"
          onClick={(e: MouseEvent<HTMLDivElement>) => e.stopPropagation()}
        >
          {children}
        </div>
      </FocusTrap>
    </div>,
    document.body,
  );
}
