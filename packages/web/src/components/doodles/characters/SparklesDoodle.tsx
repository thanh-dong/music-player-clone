import type { ReactNode } from "react";
import type { CharacterDoodleProps } from "../types.js";

export function SparklesDoodle({
  className = "",
  animate = true,
}: CharacterDoodleProps): ReactNode {
  return (
    <svg viewBox="0 0 100 120" fill="none" className={`w-6 h-6 ${className}`} aria-hidden="true">
      {/* Main star */}
      <path
        d="M50 15 L55 40 L80 45 L55 50 L50 75 L45 50 L20 45 L45 40 Z"
        fill="currentColor"
        fillOpacity="0.2"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
        className={animate ? "animate-twinkle" : ""}
      />
      {/* Small sparkle 1 */}
      <path
        d="M75 20 L77 28 L85 30 L77 32 L75 40 L73 32 L65 30 L73 28 Z"
        fill="currentColor"
        className={animate ? "animate-sparkle-1" : ""}
      />
      {/* Small sparkle 2 */}
      <path
        d="M20 60 L22 66 L28 68 L22 70 L20 76 L18 70 L12 68 L18 66 Z"
        fill="currentColor"
        className={animate ? "animate-sparkle-2" : ""}
      />
      {/* Face on main star */}
      <circle cx="45" cy="48" r="1.5" fill="currentColor" />
      <circle cx="55" cy="48" r="1.5" fill="currentColor" />
      <path
        d="M46 55 Q50 58 54 55"
        stroke="currentColor"
        strokeWidth="1"
        strokeLinecap="round"
        fill="none"
      />
    </svg>
  );
}
