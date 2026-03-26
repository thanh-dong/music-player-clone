import type { ReactNode } from "react";

interface LightbulbDoodleProps {
  className?: string;
}

export function LightbulbDoodle({ className = "" }: LightbulbDoodleProps): ReactNode {
  return (
    <svg
      viewBox="0 0 120 160"
      fill="none"
      className={`animate-pulse-scale ${className}`}
      aria-hidden="true"
    >
      {/* Lightbulb glass */}
      <ellipse
        cx="60"
        cy="55"
        rx="35"
        ry="45"
        fill="currentColor"
        fillOpacity="0.15"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        className="text-accent-primary"
      />

      {/* Filament */}
      <path
        d="M45 50 Q50 35 55 50 Q60 35 65 50 Q70 35 75 50"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        className="text-accent-secondary"
      />

      {/* Base threads */}
      <rect
        x="45"
        y="95"
        width="30"
        height="8"
        rx="2"
        fill="currentColor"
        fillOpacity="0.3"
        stroke="currentColor"
        strokeWidth="1.5"
        className="text-accent-primary"
      />
      <rect
        x="47"
        y="105"
        width="26"
        height="8"
        rx="2"
        fill="currentColor"
        fillOpacity="0.25"
        stroke="currentColor"
        strokeWidth="1.5"
        className="text-accent-primary"
      />
      <rect
        x="49"
        y="115"
        width="22"
        height="8"
        rx="2"
        fill="currentColor"
        fillOpacity="0.2"
        stroke="currentColor"
        strokeWidth="1.5"
        className="text-accent-primary"
      />

      {/* Bottom contact */}
      <ellipse
        cx="60"
        cy="128"
        rx="8"
        ry="4"
        fill="currentColor"
        fillOpacity="0.4"
        stroke="currentColor"
        strokeWidth="1.5"
        className="text-accent-primary"
      />

      {/* Light rays */}
      <g className="animate-twinkle" opacity="0.6">
        <path
          d="M60 5 L60 15 M60 95 L60 105"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          className="text-accent-secondary"
        />
        <path
          d="M20 55 L30 55 M90 55 L100 55"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          className="text-accent-secondary"
        />
        <path
          d="M32 27 L39 34 M81 76 L88 83"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          className="text-accent-secondary"
        />
        <path
          d="M88 27 L81 34 M39 76 L32 83"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          className="text-accent-secondary"
        />
      </g>

      {/* Sparkle */}
      <g className="animate-sparkle-1" opacity="0.7">
        <path
          d="M15 15 L15 25 M10 20 L20 20"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          className="text-accent-secondary"
        />
      </g>
      <g className="animate-sparkle-2" opacity="0.6">
        <path
          d="M105 25 L105 33 M101 29 L109 29"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          className="text-accent-secondary"
        />
      </g>
    </svg>
  );
}
