import type { ReactNode } from "react";

interface HeartDoodleProps {
  className?: string;
}

export function HeartDoodle({ className = "" }: HeartDoodleProps): ReactNode {
  return (
    <svg
      viewBox="0 0 100 120"
      fill="none"
      className={`animate-heart-beat ${className}`}
      aria-hidden="true"
    >
      {/* Heart body */}
      <path
        d="M50 100
           C50 100, 10 70, 10 45
           C10 25, 25 15, 40 25
           C45 28, 48 32, 50 38
           C52 32, 55 28, 60 25
           C75 15, 90 25, 90 45
           C90 70, 50 100, 50 100Z"
        fill="currentColor"
        fillOpacity="0.2"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="text-accent-primary"
      />

      {/* Left eye (happy) */}
      <path
        d="M30 45 Q35 40 40 45"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
        className="text-accent-primary"
      />

      {/* Right eye (happy) */}
      <path
        d="M60 45 Q65 40 70 45"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
        className="text-accent-primary"
      />

      {/* Big smile */}
      <path
        d="M40 55 Q50 65 60 55"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
        className="text-accent-primary"
      />

      {/* Little legs */}
      <path
        d="M40 100 Q40 110 35 115"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
        className="text-accent-primary"
      />
      <ellipse
        cx="33"
        cy="117"
        rx="4"
        ry="2.5"
        fill="currentColor"
        className="text-accent-primary"
      />

      <path
        d="M60 100 Q60 110 65 115"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
        className="text-accent-primary"
      />
      <ellipse
        cx="67"
        cy="117"
        rx="4"
        ry="2.5"
        fill="currentColor"
        className="text-accent-primary"
      />

      {/* Sparkles around */}
      <g className="animate-sparkle-1">
        <path
          d="M15 30 L15 20 M10 25 L20 25"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          className="text-accent-secondary"
        />
      </g>

      <g className="animate-sparkle-2">
        <path
          d="M85 25 L85 15 M80 20 L90 20"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          className="text-accent-secondary"
        />
      </g>

      <g className="animate-sparkle-3">
        <circle cx="5" cy="60" r="2" fill="currentColor" className="text-accent-secondary" />
      </g>

      <g className="animate-sparkle-4">
        <circle cx="95" cy="70" r="2" fill="currentColor" className="text-accent-secondary" />
      </g>
    </svg>
  );
}
