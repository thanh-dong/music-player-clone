import type { ReactNode } from "react";

interface GuitarDoodleProps {
  className?: string;
}

export function GuitarDoodle({ className = "" }: GuitarDoodleProps): ReactNode {
  return (
    <svg
      viewBox="0 0 80 160"
      fill="none"
      className={`animate-strum ${className}`}
      aria-hidden="true"
    >
      {/* Guitar body */}
      <path
        d="M40 55
           C25 55, 15 70, 15 85
           C15 95, 20 102, 25 105
           C20 108, 15 115, 15 125
           C15 145, 25 155, 40 155
           C55 155, 65 145, 65 125
           C65 115, 60 108, 55 105
           C60 102, 65 95, 65 85
           C65 70, 55 55, 40 55Z"
        fill="currentColor"
        fillOpacity="0.15"
        stroke="currentColor"
        strokeWidth="2.5"
        className="text-accent-primary"
      />

      {/* Sound hole */}
      <circle
        cx="40"
        cy="95"
        r="12"
        fill="currentColor"
        fillOpacity="0.3"
        stroke="currentColor"
        strokeWidth="1.5"
        className="text-accent-primary"
      />

      {/* Guitar neck */}
      <rect
        x="34"
        y="15"
        width="12"
        height="45"
        fill="currentColor"
        fillOpacity="0.25"
        stroke="currentColor"
        strokeWidth="1.5"
        className="text-accent-primary"
      />

      {/* Guitar head */}
      <ellipse
        cx="40"
        cy="10"
        rx="10"
        ry="8"
        fill="currentColor"
        fillOpacity="0.2"
        stroke="currentColor"
        strokeWidth="2"
        className="text-accent-primary"
      />

      {/* Strings */}
      <line
        x1="36"
        y1="10"
        x2="36"
        y2="105"
        stroke="currentColor"
        strokeWidth="0.5"
        className="text-accent-primary"
      />
      <line
        x1="38"
        y1="10"
        x2="38"
        y2="105"
        stroke="currentColor"
        strokeWidth="0.5"
        className="text-accent-primary"
      />
      <line
        x1="40"
        y1="10"
        x2="40"
        y2="105"
        stroke="currentColor"
        strokeWidth="0.5"
        className="text-accent-primary"
      />
      <line
        x1="42"
        y1="10"
        x2="42"
        y2="105"
        stroke="currentColor"
        strokeWidth="0.5"
        className="text-accent-primary"
      />
      <line
        x1="44"
        y1="10"
        x2="44"
        y2="105"
        stroke="currentColor"
        strokeWidth="0.5"
        className="text-accent-primary"
      />

      {/* Eyes */}
      <circle cx="32" cy="75" r="2" fill="currentColor" className="text-accent-primary" />
      <circle cx="48" cy="75" r="2" fill="currentColor" className="text-accent-primary" />

      {/* Smile */}
      <path
        d="M35 82 Q40 86 45 82"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        fill="none"
        className="text-accent-primary"
      />

      {/* Little arms holding the guitar */}
      <path
        d="M20 85 Q10 80 8 70"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        fill="none"
        className="text-accent-primary"
      />
      <path
        d="M60 85 Q70 80 72 70"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        fill="none"
        className="text-accent-primary"
      />

      {/* Music notes floating */}
      <g className="animate-float-note-1">
        <path
          d="M70 40 L70 25 L80 22 L80 37"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          fill="none"
          className="text-accent-secondary"
        />
        <circle cx="70" cy="40" r="2.5" fill="currentColor" className="text-accent-secondary" />
        <circle cx="80" cy="37" r="2.5" fill="currentColor" className="text-accent-secondary" />
      </g>

      <g className="animate-float-note-2">
        <path
          d="M10 50 L10 35"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          fill="none"
          className="text-accent-secondary"
        />
        <circle cx="10" cy="50" r="2" fill="currentColor" className="text-accent-secondary" />
      </g>
    </svg>
  );
}
