import type { ReactNode } from "react";

interface TrophyDoodleProps {
  className?: string;
}

export function TrophyDoodle({ className = "" }: TrophyDoodleProps): ReactNode {
  return (
    <svg
      viewBox="0 0 120 140"
      fill="none"
      className={`animate-bounce-gentle ${className}`}
      aria-hidden="true"
    >
      {/* Trophy cup body */}
      <path
        d="M30 25 L30 55 Q30 80 60 80 Q90 80 90 55 L90 25 Z"
        fill="currentColor"
        fillOpacity="0.15"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="text-accent-primary"
      />

      {/* Trophy handles */}
      <path
        d="M30 35 Q15 35 15 50 Q15 65 30 60"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="text-accent-primary"
      />
      <path
        d="M90 35 Q105 35 105 50 Q105 65 90 60"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="text-accent-primary"
      />

      {/* Trophy stem */}
      <rect
        x="52"
        y="80"
        width="16"
        height="25"
        rx="2"
        fill="currentColor"
        fillOpacity="0.2"
        stroke="currentColor"
        strokeWidth="2"
        className="text-accent-primary"
      />

      {/* Trophy base */}
      <path
        d="M35 105 L85 105 L80 125 L40 125 Z"
        fill="currentColor"
        fillOpacity="0.15"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="text-accent-primary"
      />

      {/* Star on trophy */}
      <g className="animate-twinkle">
        <path
          d="M60 40 L63 50 L73 50 L65 57 L68 67 L60 60 L52 67 L55 57 L47 50 L57 50 Z"
          fill="currentColor"
          fillOpacity="0.4"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="text-accent-secondary"
        />
      </g>

      {/* Sparkle decorations */}
      <g className="animate-sparkle-1" opacity="0.6">
        <path
          d="M20 20 L20 30 M15 25 L25 25"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          className="text-accent-secondary"
        />
      </g>
      <g className="animate-sparkle-2" opacity="0.5">
        <path
          d="M100 30 L100 38 M96 34 L104 34"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          className="text-accent-secondary"
        />
      </g>
    </svg>
  );
}
