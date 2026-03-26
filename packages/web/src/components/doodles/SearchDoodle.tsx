import type { ReactNode } from "react";

interface SearchDoodleProps {
  className?: string;
}

export function SearchDoodle({ className = "" }: SearchDoodleProps): ReactNode {
  return (
    <svg
      viewBox="0 0 120 120"
      fill="none"
      className={`animate-bounce-gentle ${className}`}
      aria-hidden="true"
    >
      {/* Magnifying glass handle */}
      <path
        d="M75 75 L95 95"
        stroke="currentColor"
        strokeWidth="4"
        strokeLinecap="round"
        className="text-accent-primary"
      />

      {/* Magnifying glass rim */}
      <circle
        cx="55"
        cy="55"
        r="35"
        fill="currentColor"
        fillOpacity="0.1"
        stroke="currentColor"
        strokeWidth="3"
        className="text-accent-primary"
      />

      {/* Glass reflection */}
      <path
        d="M40 35 Q50 30 60 35"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
        opacity="0.5"
        className="text-accent-primary"
      />

      {/* Music note inside */}
      <g className="animate-pulse-scale">
        <path
          d="M50 55 L50 40 L65 35 L65 50"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          fill="none"
          className="text-accent-secondary"
        />
        <circle cx="50" cy="55" r="4" fill="currentColor" className="text-accent-secondary" />
        <circle cx="65" cy="50" r="4" fill="currentColor" className="text-accent-secondary" />
      </g>

      {/* Eyes on the magnifying glass */}
      <circle cx="45" cy="75" r="2" fill="currentColor" className="text-accent-primary" />
      <circle cx="65" cy="75" r="2" fill="currentColor" className="text-accent-primary" />

      {/* Smile */}
      <path
        d="M50 82 Q55 86 60 82"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        fill="none"
        className="text-accent-primary"
      />

      {/* Little legs */}
      <path
        d="M45 88 Q42 100 38 108"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
        className="text-accent-primary"
      />
      <ellipse
        cx="36"
        cy="110"
        rx="4"
        ry="2.5"
        fill="currentColor"
        className="text-accent-primary"
      />

      <path
        d="M65 88 Q68 100 72 108"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
        className="text-accent-primary"
      />
      <ellipse
        cx="74"
        cy="110"
        rx="4"
        ry="2.5"
        fill="currentColor"
        className="text-accent-primary"
      />
    </svg>
  );
}
