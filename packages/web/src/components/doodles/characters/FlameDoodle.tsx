import type { ReactNode } from "react";
import type { CharacterDoodleProps } from "../types.js";

export function FlameDoodle({ className = "", animate = true }: CharacterDoodleProps): ReactNode {
  return (
    <svg viewBox="0 0 100 120" fill="none" className={`w-6 h-6 ${className}`} aria-hidden="true">
      {/* Flame body */}
      <path
        d="M50 95 Q30 95 25 75 Q22 60 35 45 Q40 38 38 28 Q45 35 50 20 Q55 35 62 28 Q60 38 65 45 Q78 60 75 75 Q70 95 50 95"
        fill="currentColor"
        fillOpacity="0.2"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinejoin="round"
        className={animate ? "animate-doodle-wiggle" : ""}
      />
      {/* Inner flame */}
      <path
        d="M50 80 Q40 80 38 68 Q36 58 45 50 Q48 55 50 42 Q52 55 55 50 Q64 58 62 68 Q60 80 50 80"
        fill="currentColor"
        fillOpacity="0.3"
      />
      {/* Face */}
      <circle cx="45" cy="65" r="2" fill="currentColor" />
      <circle cx="55" cy="65" r="2" fill="currentColor" />
      <path
        d="M46 72 Q50 75 54 72"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        fill="none"
      />
    </svg>
  );
}
