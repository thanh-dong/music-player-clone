import type { ReactNode } from "react";
import type { IconDoodleProps } from "../types.js";

export function ChevronLeftDoodle({ className = "", size = "md" }: IconDoodleProps): ReactNode {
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
      <path
        d="M16 4 Q16 5.5 14.5 6.5 L9 11.5 Q8 12.5 9 13.5 L14.5 18.5 Q16 19.5 16 21"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
      />
    </svg>
  );
}
