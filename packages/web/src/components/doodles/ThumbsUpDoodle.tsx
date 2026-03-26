import type { ReactNode } from "react";

interface ThumbsUpDoodleProps {
  className?: string;
}

export function ThumbsUpDoodle({ className = "" }: ThumbsUpDoodleProps): ReactNode {
  return (
    <svg
      viewBox="0 0 100 120"
      fill="none"
      className={`animate-bounce-excited ${className}`}
      aria-hidden="true"
    >
      {/* Thumb up hand */}
      <path
        d="M35 55
           Q30 50 35 45
           L45 35
           Q50 30 55 35
           L60 45
           Q65 50 60 55
           L60 85
           Q60 95 50 95
           L40 95
           Q30 95 30 85
           Z"
        fill="currentColor"
        fillOpacity="0.2"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="text-accent-primary"
      />

      {/* Thumb finger */}
      <path
        d="M45 35 L45 25 Q45 15 55 15 Q65 15 65 25 L65 40"
        fill="currentColor"
        fillOpacity="0.15"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="text-accent-primary"
      />

      {/* Happy face on the hand */}
      <circle cx="45" cy="65" r="2" fill="currentColor" className="text-accent-primary" />
      <circle cx="55" cy="65" r="2" fill="currentColor" className="text-accent-primary" />

      {/* Big smile */}
      <path
        d="M43 75 Q50 82 57 75"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
        className="text-accent-primary"
      />

      {/* Wrist/arm */}
      <path
        d="M35 90 L30 110"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
        className="text-accent-primary"
      />
      <ellipse cx="28" cy="113" rx="5" ry="3" fill="currentColor" className="text-accent-primary" />

      {/* Sparkles */}
      <g className="animate-sparkle-1">
        <path
          d="M75 30 L75 20 M70 25 L80 25"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          className="text-accent-secondary"
        />
      </g>
      <g className="animate-sparkle-2">
        <circle cx="80" cy="50" r="2" fill="currentColor" className="text-accent-secondary" />
      </g>
      <g className="animate-sparkle-3">
        <circle cx="20" cy="40" r="2" fill="currentColor" className="text-accent-secondary" />
      </g>
    </svg>
  );
}
