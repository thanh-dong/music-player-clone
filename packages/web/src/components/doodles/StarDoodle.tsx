import type { ReactNode } from "react";

interface StarDoodleProps {
  className?: string;
}

export function StarDoodle({ className = "" }: StarDoodleProps): ReactNode {
  return (
    <svg
      viewBox="0 0 100 120"
      fill="none"
      className={`animate-twinkle ${className}`}
      aria-hidden="true"
    >
      {/* Star body */}
      <path
        d="M50 5
           L58 35
           L90 35
           L64 55
           L74 85
           L50 68
           L26 85
           L36 55
           L10 35
           L42 35Z"
        fill="currentColor"
        fillOpacity="0.2"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="text-accent-secondary"
      />

      {/* Left eye */}
      <circle cx="40" cy="48" r="2" fill="currentColor" className="text-accent-primary" />

      {/* Right eye */}
      <circle cx="60" cy="48" r="2" fill="currentColor" className="text-accent-primary" />

      {/* Smile */}
      <path
        d="M44 56 Q50 62 56 56"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        fill="none"
        className="text-accent-primary"
      />

      {/* Little arms */}
      <path
        d="M30 55 Q20 50 15 40"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        fill="none"
        className="text-accent-primary"
      />
      <path
        d="M70 55 Q80 50 85 40"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        fill="none"
        className="text-accent-primary"
      />

      {/* Little legs */}
      <path
        d="M42 75 Q40 90 35 100"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        fill="none"
        className="text-accent-primary"
      />
      <ellipse
        cx="33"
        cy="103"
        rx="4"
        ry="2.5"
        fill="currentColor"
        className="text-accent-primary"
      />

      <path
        d="M58 75 Q60 90 65 100"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        fill="none"
        className="text-accent-primary"
      />
      <ellipse
        cx="67"
        cy="103"
        rx="4"
        ry="2.5"
        fill="currentColor"
        className="text-accent-primary"
      />
    </svg>
  );
}
