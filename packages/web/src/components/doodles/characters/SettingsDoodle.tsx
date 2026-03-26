import type { ReactNode } from "react";
import type { CharacterDoodleProps } from "../types.js";

export function SettingsDoodle({
  className = "",
  animate = true,
}: CharacterDoodleProps): ReactNode {
  return (
    <svg
      viewBox="0 0 100 120"
      fill="none"
      className={`w-6 h-6 ${animate ? "animate-spin-slow" : ""} ${className}`}
      aria-hidden="true"
    >
      {/* Gear body */}
      <circle
        cx="50"
        cy="50"
        r="25"
        fill="currentColor"
        fillOpacity="0.15"
        stroke="currentColor"
        strokeWidth="2.5"
      />
      {/* Gear teeth */}
      <rect x="46" y="15" width="8" height="10" rx="2" fill="currentColor" />
      <rect x="46" y="75" width="8" height="10" rx="2" fill="currentColor" />
      <rect x="15" y="46" width="10" height="8" rx="2" fill="currentColor" />
      <rect x="75" y="46" width="10" height="8" rx="2" fill="currentColor" />
      {/* Diagonal teeth */}
      <rect
        x="24"
        y="24"
        width="8"
        height="10"
        rx="2"
        fill="currentColor"
        transform="rotate(-45 28 29)"
      />
      <rect
        x="68"
        y="24"
        width="8"
        height="10"
        rx="2"
        fill="currentColor"
        transform="rotate(45 72 29)"
      />
      <rect
        x="24"
        y="66"
        width="8"
        height="10"
        rx="2"
        fill="currentColor"
        transform="rotate(45 28 71)"
      />
      <rect
        x="68"
        y="66"
        width="8"
        height="10"
        rx="2"
        fill="currentColor"
        transform="rotate(-45 72 71)"
      />

      {/* Center hole with face */}
      <circle cx="50" cy="50" r="10" fill="currentColor" fillOpacity="0.25" />
      <circle cx="46" cy="48" r="1.5" fill="currentColor" />
      <circle cx="54" cy="48" r="1.5" fill="currentColor" />
      <path
        d="M47 53 Q50 55 53 53"
        stroke="currentColor"
        strokeWidth="1"
        strokeLinecap="round"
        fill="none"
      />

      {/* Wrench arm */}
      <path
        d="M75 65 Q85 75 90 85"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        fill="none"
      />
      {/* Wrench head */}
      <path
        d="M86 80 L94 88 M94 80 L86 88"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
    </svg>
  );
}
