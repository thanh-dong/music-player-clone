import type { ReactNode } from "react";
import type { CharacterDoodleProps } from "../types.js";

export function HistoryDoodle({ className = "", animate = true }: CharacterDoodleProps): ReactNode {
  return (
    <svg
      viewBox="0 0 100 120"
      fill="none"
      className={`w-6 h-6 ${animate ? "animate-sway" : ""} ${className}`}
      aria-hidden="true"
    >
      {/* Clock body */}
      <circle
        cx="50"
        cy="50"
        r="35"
        fill="currentColor"
        fillOpacity="0.15"
        stroke="currentColor"
        strokeWidth="2.5"
      />
      {/* Clock face */}
      <circle
        cx="50"
        cy="50"
        r="28"
        fill="none"
        stroke="currentColor"
        strokeWidth="1"
        strokeOpacity="0.2"
      />
      {/* Clock hands */}
      <path d="M50 50 L50 28" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M50 50 L66 58" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
      {/* Center dot */}
      <circle cx="50" cy="50" r="3" fill="currentColor" />

      {/* Eyes on the clock */}
      <circle cx="40" cy="40" r="2" fill="currentColor" />
      <circle cx="60" cy="40" r="2" fill="currentColor" />
      {/* Smile */}
      <path
        d="M42 48 Q50 54 58 48"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        fill="none"
      />

      {/* Little legs */}
      <path d="M35 82 Q30 95 25 105" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <ellipse cx="23" cy="108" rx="4" ry="2.5" fill="currentColor" />
      <path d="M65 82 Q70 95 75 105" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <ellipse cx="77" cy="108" rx="4" ry="2.5" fill="currentColor" />
    </svg>
  );
}
