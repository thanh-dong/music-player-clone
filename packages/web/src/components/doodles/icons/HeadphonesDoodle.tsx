import type { ReactNode } from "react";
import type { IconDoodleProps } from "../types.js";

export function HeadphonesDoodle({ className = "", size = "md" }: IconDoodleProps): ReactNode {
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
      {/* Headband */}
      <path
        d="M4 14 Q4 4 12 4 Q20 4 20 14"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
      />
      {/* Left ear cup */}
      <rect
        x="3"
        y="12"
        width="5"
        height="8"
        rx="2"
        fill="currentColor"
        fillOpacity="0.2"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      {/* Right ear cup */}
      <rect
        x="16"
        y="12"
        width="5"
        height="8"
        rx="2"
        fill="currentColor"
        fillOpacity="0.2"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      {/* Tiny face on left cup */}
      <circle cx="5.5" cy="16" r="0.8" fill="currentColor" />
      {/* Tiny face on right cup */}
      <circle cx="18.5" cy="16" r="0.8" fill="currentColor" />
    </svg>
  );
}
