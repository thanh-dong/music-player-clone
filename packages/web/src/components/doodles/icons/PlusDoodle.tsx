import type { ReactNode } from "react";
import type { IconDoodleProps } from "../types.js";

export function PlusDoodle({ className = "", size = "md" }: IconDoodleProps): ReactNode {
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
      {/* Plus with rounded ends */}
      <path
        d="M12 4 L12 20 M4 12 L20 12"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      {/* Sparkles */}
      <path
        d="M18 4 L18 7 M16.5 5.5 L19.5 5.5"
        stroke="currentColor"
        strokeWidth="1"
        strokeLinecap="round"
        opacity="0.5"
      />
      <circle cx="5" cy="6" r="1" fill="currentColor" opacity="0.4" />
    </svg>
  );
}
