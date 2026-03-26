import type { ReactNode } from "react";
import type { IconDoodleProps } from "../types.js";

export function LinkDoodle({ className = "", size = "md" }: IconDoodleProps): ReactNode {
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
      {/* Chain link - first loop */}
      <path
        d="M8 11 Q8 8 11 8 L13 8 Q16 8 16 11 L16 12"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
      />
      {/* Chain link - second loop */}
      <path
        d="M16 13 Q16 16 13 16 L11 16 Q8 16 8 13 L8 12"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
      />
      {/* Connection point */}
      <circle cx="12" cy="12" r="1.5" fill="currentColor" />
    </svg>
  );
}
