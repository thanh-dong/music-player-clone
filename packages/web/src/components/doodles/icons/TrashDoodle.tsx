import type { ReactNode } from "react";
import type { IconDoodleProps } from "../types.js";

export function TrashDoodle({ className = "", size = "md" }: IconDoodleProps): ReactNode {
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
      {/* Trash lid */}
      <path
        d="M3 6 L21 6 M8 6 L8 4 Q8 3 9 3 L15 3 Q16 3 16 4 L16 6"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        fill="none"
      />
      {/* Trash body */}
      <path
        d="M5 6 L6 20 Q6 21 7 21 L17 21 Q18 21 18 20 L19 6"
        fill="currentColor"
        fillOpacity="0.15"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      {/* Face on trash */}
      <circle cx="10" cy="14" r="1" fill="currentColor" />
      <circle cx="14" cy="14" r="1" fill="currentColor" />
      <path
        d="M10 17 Q12 16 14 17"
        stroke="currentColor"
        strokeWidth="1"
        strokeLinecap="round"
        fill="none"
      />
      {/* Lines inside */}
      <path
        d="M9 10 L9 18 M12 10 L12 18 M15 10 L15 18"
        stroke="currentColor"
        strokeWidth="1"
        strokeOpacity="0.3"
      />
    </svg>
  );
}
