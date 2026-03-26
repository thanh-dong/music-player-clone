import type { ReactNode } from "react";
import type { IconDoodleProps } from "../types.js";

export function ChevronUpDoodle({ className = "", size = "md" }: IconDoodleProps): ReactNode {
  const sizeClasses = {
    sm: "w-4 h-4",
    md: "w-5 h-5",
    lg: "w-6 h-6",
  };

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={`${sizeClasses[size]} ${className}`}
      aria-hidden="true"
    >
      {/* Hand-drawn chevron up */}
      <path
        d="M4 16 Q4 14.5 5.5 13.5 L11 8.5 Q12 7.5 13 8.5 L18.5 13.5 Q20 14.5 20 16"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
      />
      {/* Little sparkle at top */}
      <circle cx="12" cy="5" r="1" fill="currentColor" opacity="0.5" />
    </svg>
  );
}
