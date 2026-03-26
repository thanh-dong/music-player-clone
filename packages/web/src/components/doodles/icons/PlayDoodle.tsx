import type { ReactNode } from "react";
import type { IconDoodleProps } from "../types.js";

export function PlayDoodle({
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
      {/* Play triangle with rounded corners */}
      <path
        d="M6 5.5 Q6 4 7.5 4.8 L18.5 10.3 Q20 11 20 12 Q20 13 18.5 13.7 L7.5 19.2 Q6 20 6 18.5 Z"
        fill="currentColor"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
        className={animate ? "animate-doodle-pulse" : ""}
      />
      {/* Tiny face - left eye */}
      <circle cx="10" cy="11" r="0.8" fill="white" fillOpacity="0.8" />
      {/* Tiny face - right eye */}
      <circle cx="10" cy="14" r="0.8" fill="white" fillOpacity="0.8" />
    </svg>
  );
}
