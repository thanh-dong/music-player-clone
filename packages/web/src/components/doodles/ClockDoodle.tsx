import type { ReactNode } from "react";

interface ClockDoodleProps {
  className?: string;
}

export function ClockDoodle({ className = "" }: ClockDoodleProps): ReactNode {
  return (
    <svg
      viewBox="0 0 120 140"
      fill="none"
      className={`animate-breathe ${className}`}
      aria-hidden="true"
    >
      {/* Clock body */}
      <circle
        cx="60"
        cy="60"
        r="50"
        fill="currentColor"
        fillOpacity="0.12"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        className="text-accent-primary"
      />

      {/* Inner circle */}
      <circle
        cx="60"
        cy="60"
        r="42"
        fill="none"
        stroke="currentColor"
        strokeWidth="1"
        strokeDasharray="2 4"
        opacity="0.3"
        className="text-accent-primary"
      />

      {/* Hour markers */}
      <g opacity="0.5">
        <line
          x1="60"
          y1="15"
          x2="60"
          y2="22"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          className="text-accent-primary"
        />
        <line
          x1="60"
          y1="98"
          x2="60"
          y2="105"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          className="text-accent-primary"
        />
        <line
          x1="15"
          y1="60"
          x2="22"
          y2="60"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          className="text-accent-primary"
        />
        <line
          x1="98"
          y1="60"
          x2="105"
          y2="60"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          className="text-accent-primary"
        />
      </g>

      {/* Clock hands */}
      {/* Hour hand */}
      <line
        x1="60"
        y1="60"
        x2="45"
        y2="45"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
        className="text-accent-primary"
      />
      {/* Minute hand */}
      <line
        x1="60"
        y1="60"
        x2="75"
        y2="40"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        className="text-accent-secondary"
      />

      {/* Center dot */}
      <circle cx="60" cy="60" r="4" fill="currentColor" className="text-accent-primary" />

      {/* Pendulum */}
      <g className="animate-sway">
        <line
          x1="60"
          y1="110"
          x2="60"
          y2="125"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          opacity="0.5"
          className="text-accent-primary"
        />
        <circle
          cx="60"
          cy="130"
          r="8"
          fill="currentColor"
          fillOpacity="0.3"
          stroke="currentColor"
          strokeWidth="1.5"
          className="text-accent-secondary"
        />
      </g>

      {/* Decorative music note */}
      <g className="animate-float-note-1" opacity="0.5">
        <path
          d="M100 100 L100 90 M100 100 Q105 100 105 93 Q105 87 100 87"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          fill="none"
          className="text-accent-secondary"
        />
      </g>
    </svg>
  );
}
