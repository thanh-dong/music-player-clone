import type { ReactNode } from "react";
import type { IconDoodleProps } from "../types.js";

export function ChevronDownDoodle({ className = "", size = "md" }: IconDoodleProps): ReactNode {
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
      {/* Hand-drawn chevron down */}
      <path
        d="M4 8 Q4 9.5 5.5 10.5 L11 15.5 Q12 16.5 13 15.5 L18.5 10.5 Q20 9.5 20 8"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
      />
      {/* Little sparkle at bottom */}
      <circle cx="12" cy="19" r="1" fill="currentColor" opacity="0.5" />
    </svg>
  );
}
