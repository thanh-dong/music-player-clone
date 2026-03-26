import type { ReactNode } from "react";
import type { IconDoodleProps } from "../types.js";

export function StopDoodle({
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
      {/* Rounded square */}
      <rect
        x="5"
        y="5"
        width="14"
        height="14"
        rx="3"
        fill="currentColor"
        className={animate ? "animate-doodle-pulse" : ""}
      />
      {/* Tiny face */}
      <circle cx="10" cy="11" r="1" fill="white" fillOpacity="0.7" />
      <circle cx="14" cy="11" r="1" fill="white" fillOpacity="0.7" />
      <path
        d="M10 15 Q12 16 14 15"
        stroke="white"
        strokeWidth="1"
        strokeLinecap="round"
        fill="none"
        opacity="0.7"
      />
    </svg>
  );
}
