import type { ReactNode } from "react";
import type { IconDoodleProps } from "../types.js";

export function CheckDoodle({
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
      className={`${sizeClasses[size]} ${animate ? "animate-doodle-bounce" : ""} ${className}`}
      aria-hidden="true"
    >
      {/* Checkmark with bounce */}
      <path
        d="M4 12 Q4 12 8 16 L20 6"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
      {/* Little sparkle */}
      <circle cx="20" cy="6" r="1.5" fill="currentColor" opacity="0.6" />
    </svg>
  );
}
