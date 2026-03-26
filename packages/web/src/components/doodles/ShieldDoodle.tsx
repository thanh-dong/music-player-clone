import type { ReactNode } from "react";

interface ShieldDoodleProps {
  className?: string;
}

export function ShieldDoodle({ className = "" }: ShieldDoodleProps): ReactNode {
  return (
    <svg
      viewBox="0 0 120 140"
      fill="none"
      className={`animate-sway ${className}`}
      aria-hidden="true"
    >
      {/* Shield outline */}
      <path
        d="M60 10 L100 25 L100 60 Q100 95 60 125 Q20 95 20 60 L20 25 Z"
        fill="currentColor"
        fillOpacity="0.12"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="text-accent-primary"
      />

      {/* Inner shield border */}
      <path
        d="M60 20 L90 32 L90 58 Q90 88 60 112 Q30 88 30 58 L30 32 Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray="4 4"
        opacity="0.5"
        className="text-accent-primary"
      />

      {/* Checkmark */}
      <path
        d="M40 60 L55 75 L80 45"
        fill="none"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="text-accent-secondary"
      />

      {/* Decorative dots */}
      <circle
        cx="25"
        cy="20"
        r="3"
        fill="currentColor"
        opacity="0.4"
        className="text-accent-secondary"
      />
      <circle
        cx="95"
        cy="20"
        r="3"
        fill="currentColor"
        opacity="0.4"
        className="text-accent-secondary"
      />
      <circle
        cx="60"
        cy="5"
        r="2"
        fill="currentColor"
        opacity="0.5"
        className="text-accent-secondary"
      />
    </svg>
  );
}
