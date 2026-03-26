import type { ReactNode } from "react";

interface PartyLightsDoodleProps {
  className?: string;
}

export function PartyLightsDoodle({ className = "" }: PartyLightsDoodleProps): ReactNode {
  return (
    <svg viewBox="0 0 200 60" fill="none" className={`${className}`} aria-hidden="true">
      {/* String wire */}
      <path
        d="M10 20 Q50 35 100 20 Q150 5 190 20"
        stroke="currentColor"
        strokeWidth="1.5"
        fill="none"
        className="text-accent-primary"
      />

      {/* Light 1 - Red/Coral */}
      <g className="animate-blink-1">
        <path
          d="M30 24 L30 32"
          stroke="currentColor"
          strokeWidth="1.5"
          className="text-accent-primary"
        />
        <circle
          cx="30"
          cy="38"
          r="6"
          fill="currentColor"
          fillOpacity="0.6"
          className="text-accent-primary"
        />
      </g>

      {/* Light 2 - Secondary */}
      <g className="animate-blink-2">
        <path
          d="M65 28 L65 36"
          stroke="currentColor"
          strokeWidth="1.5"
          className="text-accent-primary"
        />
        <circle
          cx="65"
          cy="42"
          r="6"
          fill="currentColor"
          fillOpacity="0.5"
          className="text-accent-secondary"
        />
      </g>

      {/* Light 3 - Primary */}
      <g className="animate-blink-3">
        <path
          d="M100 22 L100 30"
          stroke="currentColor"
          strokeWidth="1.5"
          className="text-accent-primary"
        />
        <circle
          cx="100"
          cy="36"
          r="6"
          fill="currentColor"
          fillOpacity="0.6"
          className="text-accent-primary"
        />
      </g>

      {/* Light 4 - Secondary */}
      <g className="animate-blink-4">
        <path
          d="M135 18 L135 26"
          stroke="currentColor"
          strokeWidth="1.5"
          className="text-accent-primary"
        />
        <circle
          cx="135"
          cy="32"
          r="6"
          fill="currentColor"
          fillOpacity="0.5"
          className="text-accent-secondary"
        />
      </g>

      {/* Light 5 - Primary */}
      <g className="animate-blink-5">
        <path
          d="M170 22 L170 30"
          stroke="currentColor"
          strokeWidth="1.5"
          className="text-accent-primary"
        />
        <circle
          cx="170"
          cy="36"
          r="6"
          fill="currentColor"
          fillOpacity="0.6"
          className="text-accent-primary"
        />
      </g>
    </svg>
  );
}
