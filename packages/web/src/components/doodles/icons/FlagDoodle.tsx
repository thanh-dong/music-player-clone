import type { ReactNode } from "react";
import type { IconDoodleProps } from "../types.js";

export function FlagDoodle({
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
      {/* Flag pole */}
      <path d="M5 4 L5 21" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      {/* Flag waving */}
      <path
        d="M5 5 Q12 3 19 5 L19 14 Q12 12 5 14 Z"
        fill="currentColor"
        fillOpacity="0.2"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
        className={animate ? "animate-doodle-wiggle" : ""}
      />
    </svg>
  );
}
