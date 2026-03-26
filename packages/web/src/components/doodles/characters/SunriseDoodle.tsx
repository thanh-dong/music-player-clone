import type { ReactNode } from "react";
import type { CharacterDoodleProps } from "../types.js";

export function SunriseDoodle({ className = "", animate = true }: CharacterDoodleProps): ReactNode {
  return (
    <svg viewBox="0 0 100 120" fill="none" className={`w-6 h-6 ${className}`} aria-hidden="true">
      {/* Hills */}
      <path
        d="M10 80 Q30 60 50 75 Q70 60 90 80 L90 90 L10 90 Z"
        fill="currentColor"
        fillOpacity="0.2"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      {/* Sun peeking */}
      <circle
        cx="50"
        cy="65"
        r="15"
        fill="currentColor"
        fillOpacity="0.3"
        stroke="currentColor"
        strokeWidth="2"
        className={animate ? "animate-pulse-scale" : ""}
      />
      {/* Sun rays */}
      <path d="M50 40 L50 35" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <path d="M30 50 L25 45" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <path d="M70 50 L75 45" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      {/* Sun face */}
      <circle cx="45" cy="62" r="1.5" fill="currentColor" />
      <circle cx="55" cy="62" r="1.5" fill="currentColor" />
      <path
        d="M46 68 Q50 70 54 68"
        stroke="currentColor"
        strokeWidth="1"
        strokeLinecap="round"
        fill="none"
      />
    </svg>
  );
}
