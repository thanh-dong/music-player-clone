import type { ReactNode } from "react";
import type { IconDoodleProps } from "../types.js";

export function PencilDoodle({ className = "", size = "md" }: IconDoodleProps): ReactNode {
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
      {/* Pencil body */}
      <path
        d="M4 20 L4 16 L15 5 L19 9 L8 20 Z"
        fill="currentColor"
        fillOpacity="0.2"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      {/* Pencil tip */}
      <path d="M4 20 L7 17 L4 16 Z" fill="currentColor" />
      {/* Eraser */}
      <path
        d="M15 5 L17 3 Q18 2 19 3 L21 5 Q22 6 21 7 L19 9"
        fill="currentColor"
        fillOpacity="0.3"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      {/* Tiny face */}
      <circle cx="10" cy="12" r="0.8" fill="currentColor" />
      <circle cx="13" cy="9" r="0.8" fill="currentColor" />
    </svg>
  );
}
