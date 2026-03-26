import type { ReactNode } from "react";
import type { IconDoodleProps } from "../types.js";

export function ShieldCheckDoodle({ className = "", size = "md" }: IconDoodleProps): ReactNode {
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
      {/* Shield */}
      <path
        d="M4 6 Q4 4 6 4 L18 4 Q20 4 20 6 L20 11 Q20 18 12 21 Q4 18 4 11 Z"
        fill="currentColor"
        fillOpacity="0.15"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      {/* Check */}
      <path
        d="M8 12 L11 15 L16 9"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
