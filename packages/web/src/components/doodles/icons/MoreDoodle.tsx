import type { ReactNode } from "react";
import type { IconDoodleProps } from "../types.js";

export function MoreDoodle({ className = "", size = "md" }: IconDoodleProps): ReactNode {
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
      {/* Three dancing dots */}
      <circle cx="6" cy="12" r="2" fill="currentColor" className="animate-bounce-gentle" />
      <circle
        cx="12"
        cy="12"
        r="2"
        fill="currentColor"
        className="animate-bounce-gentle"
        style={{ animationDelay: "0.2s" }}
      />
      <circle
        cx="18"
        cy="12"
        r="2"
        fill="currentColor"
        className="animate-bounce-gentle"
        style={{ animationDelay: "0.4s" }}
      />
    </svg>
  );
}
