import type { ReactNode } from "react";
import type { IconDoodleProps } from "../types.js";

export function PauseDoodle({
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
      className={`${sizeClasses[size]} ${className}`}
      aria-hidden="true"
    >
      {/* Left bar with rounded ends */}
      <rect
        x="6"
        y="5"
        width="4"
        height="14"
        rx="1.5"
        fill="currentColor"
        className={animate ? "animate-doodle-pulse" : ""}
      />
      {/* Right bar with rounded ends */}
      <rect
        x="14"
        y="5"
        width="4"
        height="14"
        rx="1.5"
        fill="currentColor"
        className={animate ? "animate-doodle-pulse" : ""}
      />
      {/* Tiny eyes on the bars */}
      <circle cx="8" cy="9" r="0.6" fill="white" fillOpacity="0.7" />
      <circle cx="16" cy="9" r="0.6" fill="white" fillOpacity="0.7" />
    </svg>
  );
}
