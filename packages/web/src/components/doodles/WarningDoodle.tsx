import type { ReactNode } from "react";

interface WarningDoodleProps {
  className?: string;
}

export function WarningDoodle({ className = "" }: WarningDoodleProps): ReactNode {
  return (
    <svg
      viewBox="0 0 120 120"
      fill="none"
      className={`animate-sway ${className}`}
      aria-hidden="true"
    >
      {/* Triangle body */}
      <path
        d="M60 10 L110 100 Q112 105 108 108 Q106 110 100 110 L20 110 Q14 110 12 108 Q8 105 10 100 Z"
        fill="currentColor"
        fillOpacity="0.15"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="text-accent-primary"
      />

      {/* Inner border */}
      <path
        d="M60 25 L98 95 Q99 97 97 98 Q96 99 94 99 L26 99 Q24 99 23 98 Q21 97 22 95 Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray="3 3"
        opacity="0.4"
        className="text-accent-primary"
      />

      {/* Exclamation mark */}
      <g>
        {/* Top part */}
        <rect
          x="54"
          y="40"
          width="12"
          height="35"
          rx="3"
          fill="currentColor"
          fillOpacity="0.6"
          className="text-accent-secondary"
        />
        {/* Dot */}
        <circle cx="60" cy="88" r="6" fill="currentColor" className="text-accent-secondary" />
      </g>

      {/* Decorative sparkles */}
      <g className="animate-sparkle-1" opacity="0.5">
        <path
          d="M15 30 L15 40 M10 35 L20 35"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          className="text-accent-secondary"
        />
      </g>
      <g className="animate-sparkle-2" opacity="0.4">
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
