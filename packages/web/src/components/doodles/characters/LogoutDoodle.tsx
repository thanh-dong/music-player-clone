import type { ReactNode } from "react";
import type { CharacterDoodleProps } from "../types.js";

export function LogoutDoodle({ className = "", animate = true }: CharacterDoodleProps): ReactNode {
  return (
    <svg viewBox="0 0 100 120" fill="none" className={`w-6 h-6 ${className}`} aria-hidden="true">
      {/* Door frame */}
      <rect
        x="20"
        y="20"
        width="50"
        height="70"
        rx="4"
        fill="currentColor"
        fillOpacity="0.1"
        stroke="currentColor"
        strokeWidth="2.5"
      />
      {/* Door opening */}
      <rect x="28" y="28" width="34" height="54" rx="2" fill="currentColor" fillOpacity="0.05" />

      {/* Door handle */}
      <circle cx="55" cy="55" r="3" fill="currentColor" />

      {/* Waving hand character */}
      <g className={animate ? "animate-dance" : ""}>
        {/* Hand palm */}
        <circle
          cx="78"
          cy="55"
          r="12"
          fill="currentColor"
          fillOpacity="0.2"
          stroke="currentColor"
          strokeWidth="2"
        />
        {/* Fingers */}
        <ellipse cx="78" cy="38" rx="3" ry="6" fill="currentColor" />
        <ellipse cx="68" cy="42" rx="3" ry="5" fill="currentColor" transform="rotate(-30 68 42)" />
        <ellipse cx="88" cy="42" rx="3" ry="5" fill="currentColor" transform="rotate(30 88 42)" />
        <ellipse
          cx="65"
          cy="52"
          rx="2.5"
          ry="4"
          fill="currentColor"
          transform="rotate(-60 65 52)"
        />
        <ellipse cx="91" cy="52" rx="2.5" ry="4" fill="currentColor" transform="rotate(60 91 52)" />

        {/* Face on hand */}
        <circle cx="75" cy="52" r="1.5" fill="currentColor" />
        <circle cx="81" cy="52" r="1.5" fill="currentColor" />
        <path
          d="M75 58 Q78 60 81 58"
          stroke="currentColor"
          strokeWidth="1"
          strokeLinecap="round"
          fill="none"
        />
      </g>
    </svg>
  );
}
