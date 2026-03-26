import type { ReactNode } from "react";
import type { IconDoodleProps } from "../types.js";

export function SkipDoodle({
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
      {/* Triangle */}
      <path
        d="M6 6 Q6 4.5 7.5 5.3 L15 9.5 L15 6.5 Q15 5 16.5 5.8 L20.5 8.3 Q22 9 22 10.3 L22 13.7 Q22 15 20.5 15.7 L16.5 18.2 Q15 19 15 17.5 L15 14.5 L7.5 18.7 Q6 19.5 6 18 Z"
        fill="currentColor"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
        className={animate ? "animate-doodle-wiggle" : ""}
      />
      {/* Motion lines */}
      <path
        d="M3 8 L3 16"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeOpacity="0.5"
      />
    </svg>
  );
}
