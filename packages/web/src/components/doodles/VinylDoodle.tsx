import type { ReactNode } from "react";

interface VinylDoodleProps {
  className?: string;
}

export function VinylDoodle({ className = "" }: VinylDoodleProps): ReactNode {
  return (
    <svg
      viewBox="0 0 120 140"
      fill="none"
      className={`animate-spin-slow ${className}`}
      aria-hidden="true"
    >
      {/* Vinyl body */}
      <circle
        cx="60"
        cy="60"
        r="50"
        fill="currentColor"
        fillOpacity="0.15"
        stroke="currentColor"
        strokeWidth="2.5"
      />

      {/* Grooves */}
      <circle
        cx="60"
        cy="60"
        r="40"
        stroke="currentColor"
        strokeWidth="1"
        strokeOpacity="0.3"
        fill="none"
      />
      <circle
        cx="60"
        cy="60"
        r="30"
        stroke="currentColor"
        strokeWidth="1"
        strokeOpacity="0.3"
        fill="none"
      />
      <circle
        cx="60"
        cy="60"
        r="20"
        stroke="currentColor"
        strokeWidth="1"
        strokeOpacity="0.3"
        fill="none"
      />

      {/* Center label */}
      <circle
        cx="60"
        cy="60"
        r="12"
        fill="currentColor"
        fillOpacity="0.25"
        stroke="currentColor"
        strokeWidth="1.5"
      />

      {/* Center hole */}
      <circle cx="60" cy="60" r="3" fill="currentColor" />

      {/* Left eye */}
      <circle cx="52" cy="55" r="2" fill="currentColor" />

      {/* Right eye */}
      <circle cx="68" cy="55" r="2" fill="currentColor" />

      {/* Smile */}
      <path
        d="M55 62 Q60 66 65 62"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        fill="none"
      />

      {/* Arms */}
      <path
        d="M15 50 Q5 40 8 30"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
      />
      <path
        d="M105 50 Q115 40 112 30"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
      />

      {/* Legs dancing */}
      <path
        d="M45 105 Q40 120 35 125"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
      />
      <ellipse cx="33" cy="128" rx="5" ry="3" fill="currentColor" />
      <path
        d="M75 105 Q85 115 90 120"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
      />
      <ellipse cx="92" cy="123" rx="5" ry="3" fill="currentColor" />

      {/* Music notes floating around */}
      <g className="animate-float-note-1">
        <path
          d="M95 15 L95 5 L105 2 L105 12"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          fill="none"
        />
        <circle cx="95" cy="15" r="2.5" fill="currentColor" />
        <circle cx="105" cy="12" r="2.5" fill="currentColor" />
      </g>

      <g className="animate-float-note-2">
        <path
          d="M20 20 L20 10"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          fill="none"
        />
        <circle cx="20" cy="20" r="2" fill="currentColor" />
      </g>
    </svg>
  );
}
