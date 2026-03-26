import type { ReactNode } from "react";
import type { IconDoodleProps } from "../types.js";

export function VolumeOffDoodle({ className = "", size = "md" }: IconDoodleProps): ReactNode {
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
      {/* Speaker body */}
      <path
        d="M4 9 Q4 8 5 8 L8 8 L12 5 Q13 4 13 5.5 L13 18.5 Q13 20 12 19 L8 16 L5 16 Q4 16 4 15 Z"
        fill="currentColor"
        fillOpacity="0.2"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      {/* X mark */}
      <path
        d="M16 9 L21 15 M21 9 L16 15"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}
