import type { ReactNode } from "react";
import type { CharacterDoodleProps } from "../types.js";

export function MusicDoodle({ className = "", animate = true }: CharacterDoodleProps): ReactNode {
  return (
    <svg viewBox="0 0 100 120" fill="none" className={`w-6 h-6 ${className}`} aria-hidden="true">
      {/* Music note */}
      <path
        d="M35 70 L35 30 L65 20 L65 60"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        fill="none"
      />
      <ellipse
        cx="30"
        cy="72"
        rx="8"
        ry="6"
        fill="currentColor"
        fillOpacity="0.3"
        stroke="currentColor"
        strokeWidth="2"
      />
      <ellipse
        cx="60"
        cy="62"
        rx="8"
        ry="6"
        fill="currentColor"
        fillOpacity="0.3"
        stroke="currentColor"
        strokeWidth="2"
      />

      {/* Headphones on note */}
      <path
        d="M25 45 Q25 20 50 15 Q75 20 75 45"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
      />
      <rect
        x="20"
        y="42"
        width="8"
        height="12"
        rx="2"
        fill="currentColor"
        fillOpacity="0.3"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <rect
        x="72"
        y="42"
        width="8"
        height="12"
        rx="2"
        fill="currentColor"
        fillOpacity="0.3"
        stroke="currentColor"
        strokeWidth="1.5"
      />

      {/* Face on note head */}
      <circle
        cx="35"
        cy="55"
        r="1.5"
        fill="currentColor"
        className={animate ? "animate-blink-1" : ""}
      />
      <circle
        cx="45"
        cy="55"
        r="1.5"
        fill="currentColor"
        className={animate ? "animate-blink-1" : ""}
      />
    </svg>
  );
}
