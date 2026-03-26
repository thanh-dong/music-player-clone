import type { ReactNode } from "react";
import type { CharacterDoodleProps } from "../types.js";

export function FlaskDoodle({ className = "", animate = true }: CharacterDoodleProps): ReactNode {
  return (
    <svg viewBox="0 0 100 120" fill="none" className={`w-6 h-6 ${className}`} aria-hidden="true">
      {/* Flask neck */}
      <path
        d="M40 15 L40 35 L25 70 Q20 80 30 85 L70 85 Q80 80 75 70 L60 35 L60 15"
        fill="currentColor"
        fillOpacity="0.15"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      {/* Flask rim */}
      <rect
        x="35"
        y="10"
        width="30"
        height="8"
        rx="2"
        fill="currentColor"
        fillOpacity="0.3"
        stroke="currentColor"
        strokeWidth="2"
      />

      {/* Bubbles inside */}
      <circle
        cx="45"
        cy="70"
        r="4"
        fill="currentColor"
        fillOpacity="0.4"
        className={animate ? "animate-float" : ""}
      />
      <circle
        cx="55"
        cy="60"
        r="3"
        fill="currentColor"
        fillOpacity="0.4"
        className={animate ? "animate-float" : ""}
        style={{ animationDelay: "0.5s" }}
      />
      <circle
        cx="50"
        cy="75"
        r="2.5"
        fill="currentColor"
        fillOpacity="0.4"
        className={animate ? "animate-float" : ""}
        style={{ animationDelay: "1s" }}
      />

      {/* Face on flask */}
      <circle cx="43" cy="45" r="2" fill="currentColor" />
      <circle cx="57" cy="45" r="2" fill="currentColor" />
      <path
        d="M45 52 Q50 56 55 52"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        fill="none"
      />

      {/* Little legs */}
      <path d="M35 85 Q30 98 25 108" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <ellipse cx="23" cy="111" rx="4" ry="2.5" fill="currentColor" />
      <path d="M65 85 Q70 98 75 108" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <ellipse cx="77" cy="111" rx="4" ry="2.5" fill="currentColor" />
    </svg>
  );
}
