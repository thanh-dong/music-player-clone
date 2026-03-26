import type { ReactNode } from "react";
import type { CharacterDoodleProps } from "../types.js";

export function UndoDoodle({ className = "", animate = true }: CharacterDoodleProps): ReactNode {
  return (
    <svg viewBox="0 0 100 120" fill="none" className={`w-6 h-6 ${className}`} aria-hidden="true">
      {/* Curved arrow */}
      <path
        d="M70 80 Q80 60 70 40 Q60 25 40 30"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
        fill="none"
        className={animate ? "animate-doodle-wiggle" : ""}
      />
      {/* Arrow head */}
      <path
        d="M50 20 L35 30 L50 40"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
      {/* Little character at arrow base */}
      <circle
        cx="70"
        cy="85"
        r="8"
        fill="currentColor"
        fillOpacity="0.2"
        stroke="currentColor"
        strokeWidth="2"
      />
      <circle cx="68" cy="83" r="1.5" fill="currentColor" />
      <circle cx="72" cy="83" r="1.5" fill="currentColor" />
      <path
        d="M68 88 Q70 90 72 88"
        stroke="currentColor"
        strokeWidth="1"
        strokeLinecap="round"
        fill="none"
      />
    </svg>
  );
}
