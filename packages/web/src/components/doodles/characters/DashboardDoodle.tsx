import type { ReactNode } from "react";
import type { CharacterDoodleProps } from "../types.js";

export function DashboardDoodle({
  className = "",
  animate = true,
}: CharacterDoodleProps): ReactNode {
  return (
    <svg
      viewBox="0 0 100 120"
      fill="none"
      className={`w-6 h-6 ${animate ? "animate-bounce-gentle" : ""} ${className}`}
      aria-hidden="true"
    >
      {/* Stage/screen body */}
      <rect
        x="15"
        y="20"
        width="70"
        height="50"
        rx="6"
        fill="currentColor"
        fillOpacity="0.15"
        stroke="currentColor"
        strokeWidth="2.5"
      />
      {/* Screen content - mini equalizer */}
      <rect x="25" y="35" width="8" height="20" rx="2" fill="currentColor" fillOpacity="0.4" />
      <rect x="38" y="30" width="8" height="30" rx="2" fill="currentColor" fillOpacity="0.4" />
      <rect x="51" y="40" width="8" height="15" rx="2" fill="currentColor" fillOpacity="0.4" />
      <rect x="64" y="32" width="8" height="25" rx="2" fill="currentColor" fillOpacity="0.4" />

      {/* Left eye */}
      <circle cx="38" cy="55" r="2.5" fill="currentColor" />
      {/* Right eye */}
      <circle cx="62" cy="55" r="2.5" fill="currentColor" />
      {/* Smile */}
      <path
        d="M42 62 Q50 68 58 62"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
      />

      {/* Little legs */}
      <path d="M35 70 Q32 85 28 95" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <ellipse cx="26" cy="98" rx="4" ry="2.5" fill="currentColor" />
      <path d="M65 70 Q68 85 72 95" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <ellipse cx="74" cy="98" rx="4" ry="2.5" fill="currentColor" />
    </svg>
  );
}
