import type { ReactNode } from "react";
import type { IconDoodleProps } from "../types.js";

export function DiscDoodle({
  className = "",
  size = "md",
  animate = false,
}: IconDoodleProps): ReactNode {
  const sizeClasses = {
    sm: "w-4 h-4",
    md: "w-5 h-5",
    lg: "w-6 h-6",
  };

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={`${sizeClasses[size]} ${animate ? "animate-spin-slow" : ""} ${className}`}
      aria-hidden="true"
    >
      {/* Outer circle */}
      <circle
        cx="12"
        cy="12"
        r="9"
        fill="currentColor"
        fillOpacity="0.15"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      {/* Groove */}
      <circle
        cx="12"
        cy="12"
        r="6"
        stroke="currentColor"
        strokeWidth="1"
        strokeOpacity="0.3"
        fill="none"
      />
      {/* Center */}
      <circle cx="12" cy="12" r="2.5" fill="currentColor" />
    </svg>
  );
}
