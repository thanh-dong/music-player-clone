import type { ReactNode } from "react";
import type { IconDoodleProps } from "../types.js";

export function SortDoodle({ className = "", size = "md" }: IconDoodleProps): ReactNode {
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
      {/* Up arrow */}
      <path
        d="M8 16 L8 6 M8 6 L4 10 M8 6 L12 10"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Down arrow */}
      <path
        d="M16 8 L16 18 M16 18 L12 14 M16 18 L20 14"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity="0.6"
      />
    </svg>
  );
}
