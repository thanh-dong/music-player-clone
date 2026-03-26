import type { ReactNode } from "react";
import type { IconDoodleProps } from "../types.js";

export function RefreshDoodle({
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
      {/* Circular arrow */}
      <path
        d="M4 12 Q4 6 9 4.5 Q14 3 17 7"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
      />
      <path
        d="M20 12 Q20 18 15 19.5 Q10 21 7 17"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
      />
      {/* Arrow head */}
      <path
        d="M17 7 L17 3 L13 4"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
