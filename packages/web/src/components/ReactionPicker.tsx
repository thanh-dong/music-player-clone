import data from "@emoji-mart/data";
import Picker from "@emoji-mart/react";
import type { ReactNode, RefObject } from "react";
import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

interface EmojiMartEmoji {
  native: string;
}

interface ReactionPickerProps {
  onSelect: (emoji: string) => void;
  onClose: () => void;
  anchorRef: RefObject<HTMLElement | null>;
}

export const ReactionPicker = memo(function ReactionPicker({
  onSelect,
  onClose,
  anchorRef,
}: ReactionPickerProps): ReactNode {
  const pickerRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);

  const handleEmojiSelect = useCallback(
    (emoji: EmojiMartEmoji) => {
      onSelect(emoji.native);
    },
    [onSelect],
  );

  // Position the picker relative to the anchor, preferring above-right.
  // Falls back to below if there's not enough space above.
  useLayoutEffect(() => {
    if (!anchorRef.current) return;
    const rect = anchorRef.current.getBoundingClientRect();
    const pickerHeight = 435; // emoji-mart default height
    const pickerWidth = 352; // emoji-mart default width
    const gap = 8;

    let top: number;
    if (rect.top - pickerHeight - gap > 0) {
      // Enough space above
      top = rect.top - pickerHeight - gap;
    } else {
      // Open below
      top = rect.bottom + gap;
    }

    // Align right edge to anchor right, clamp to viewport
    let left = rect.right - pickerWidth;
    if (left < 8) left = 8;
    if (left + pickerWidth > window.innerWidth - 8) {
      left = window.innerWidth - pickerWidth - 8;
    }

    setPosition({ top, left });
  }, [anchorRef]);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent): void {
      const target = event.target as Node;
      if (
        pickerRef.current &&
        !pickerRef.current.contains(target) &&
        anchorRef.current &&
        !anchorRef.current.contains(target)
      ) {
        onClose();
      }
    }

    function handleEscape(event: KeyboardEvent): void {
      if (event.key === "Escape") {
        onClose();
      }
    }

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [onClose, anchorRef]);

  if (!position) return null;

  return createPortal(
    // biome-ignore lint/a11y/useKeyWithClickEvents: stopPropagation to prevent row click
    // biome-ignore lint/a11y/noStaticElementInteractions: stopPropagation wrapper
    <div
      ref={pickerRef}
      className="fixed z-[100]"
      style={{ top: position.top, left: position.left }}
      onClick={(e) => e.stopPropagation()}
    >
      <Picker
        data={data}
        onEmojiSelect={handleEmojiSelect}
        theme="dark"
        previewPosition="none"
        skinTonePosition="none"
        maxFrequentRows={2}
        perLine={8}
      />
    </div>,
    document.body,
  );
});
