import type { ReactNode } from "react";
import type { IconDoodleProps } from "../types.js";

export function VolumeHighDoodle({ className = "", size = "md" }: IconDoodleProps): ReactNode {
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
      {/* Two waves */}
      <path
        d="M16 9.5 Q19 12 16 14.5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        fill="none"
      />
      <path
        d="M19 7.5 Q23 12 19 16.5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        fill="none"
        strokeOpacity="0.6"
      />
    </svg>
  );
}
