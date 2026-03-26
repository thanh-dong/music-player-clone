import type { ReactNode } from "react";

interface PeopleDoodleProps {
  className?: string;
}

export function PeopleDoodle({ className = "" }: PeopleDoodleProps): ReactNode {
  return (
    <svg
      viewBox="0 0 140 120"
      fill="none"
      className={`animate-breathe ${className}`}
      aria-hidden="true"
    >
      {/* Person 1 (left) */}
      <g opacity="0.8">
        {/* Head */}
        <circle
          cx="35"
          cy="35"
          r="18"
          fill="currentColor"
          fillOpacity="0.15"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          className="text-accent-primary"
        />
        {/* Body */}
        <path
          d="M20 85 Q20 55 35 55 Q50 55 50 85"
          fill="currentColor"
          fillOpacity="0.12"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          className="text-accent-primary"
        />
        {/* Smile */}
        <path
          d="M30 40 Q35 44 40 40"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          className="text-accent-primary"
        />
      </g>

      {/* Person 2 (center, main) */}
      <g>
        {/* Head */}
        <circle
          cx="70"
          cy="40"
          r="22"
          fill="currentColor"
          fillOpacity="0.2"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          className="text-accent-primary"
        />
        {/* Body */}
        <path
          d="M50 100 Q50 65 70 65 Q90 65 90 100"
          fill="currentColor"
          fillOpacity="0.15"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          className="text-accent-primary"
        />
        {/* Smile */}
        <path
          d="M63 48 Q70 53 77 48"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          className="text-accent-primary"
        />
        {/* Eyes */}
        <circle cx="62" cy="38" r="2" fill="currentColor" className="text-accent-primary" />
        <circle cx="78" cy="38" r="2" fill="currentColor" className="text-accent-primary" />
      </g>

      {/* Person 3 (right) */}
      <g opacity="0.8">
        {/* Head */}
        <circle
          cx="105"
          cy="35"
          r="18"
          fill="currentColor"
          fillOpacity="0.15"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          className="text-accent-primary"
        />
        {/* Body */}
        <path
          d="M90 85 Q90 55 105 55 Q120 55 120 85"
          fill="currentColor"
          fillOpacity="0.12"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          className="text-accent-primary"
        />
        {/* Smile */}
        <path
          d="M100 40 Q105 44 110 40"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          className="text-accent-primary"
        />
      </g>

      {/* Decorative music notes */}
      <g className="animate-float-note-1" opacity="0.5">
        <path
          d="M10 25 L10 15 M10 25 Q15 25 15 18 Q15 12 10 12"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          fill="none"
          className="text-accent-secondary"
        />
      </g>
      <g className="animate-float-note-2" opacity="0.4">
        <path
          d="M125 20 L125 10 M125 20 Q130 20 130 14 Q130 8 125 8"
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
