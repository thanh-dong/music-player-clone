import type { ReactNode } from "react";
import type { IconDoodleProps } from "../types.js";

export function MuteBellDoodle({ className = "", size = "md" }: IconDoodleProps): ReactNode {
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
      {/* Bell body */}
      <path
        d="M12 3 Q16 3 16 8 L16 14 L19 17 Q19.5 17.5 18.5 17.5 L5.5 17.5 Q4.5 17.5 5 17 L8 14 L8 8 Q8 3 12 3"
        fill="currentColor"
        fillOpacity="0.2"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      {/* Bell clapper */}
      <circle cx="12" cy="19" r="1.5" fill="currentColor" />
      {/* Slash */}
      <path d="M4 5 L20 19" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}
