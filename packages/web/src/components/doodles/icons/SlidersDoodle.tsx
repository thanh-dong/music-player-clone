import type { ReactNode } from "react";
import type { IconDoodleProps } from "../types.js";

export function SlidersDoodle({ className = "", size = "md" }: IconDoodleProps): ReactNode {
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
      {/* First slider */}
      <path d="M6 4 L6 20" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="6" cy="10" r="2.5" fill="currentColor" />
      {/* Second slider */}
      <path d="M18 4 L18 20" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="18" cy="15" r="2.5" fill="currentColor" />
    </svg>
  );
}
