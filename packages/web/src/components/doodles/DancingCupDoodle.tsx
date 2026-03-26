import type { ReactNode } from "react";

interface DancingCupDoodleProps {
  className?: string;
}

export function DancingCupDoodle({ className = "" }: DancingCupDoodleProps): ReactNode {
  return (
    <svg
      viewBox="0 0 100 140"
      fill="none"
      className={`animate-dance ${className}`}
      aria-hidden="true"
    >
      {/* Cup body */}
      <path
        d="M25 30 L30 85 Q30 95 50 95 Q70 95 70 85 L75 30 Z"
        fill="currentColor"
        fillOpacity="0.2"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="text-accent-primary"
      />

      {/* Cup rim */}
      <ellipse
        cx="50"
        cy="30"
        rx="25"
        ry="6"
        fill="currentColor"
        fillOpacity="0.3"
        stroke="currentColor"
        strokeWidth="2"
        className="text-accent-primary"
      />

      {/* Coffee liquid */}
      <ellipse
        cx="50"
        cy="32"
        rx="20"
        ry="4"
        fill="currentColor"
        fillOpacity="0.5"
        className="text-accent-secondary"
      />

      {/* Handle */}
      <path
        d="M75 40 Q90 40 90 55 Q90 70 75 70"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
        fill="none"
        className="text-accent-primary"
      />

      {/* Happy eyes */}
      <circle cx="40" cy="50" r="2.5" fill="currentColor" className="text-accent-primary" />
      <circle cx="60" cy="50" r="2.5" fill="currentColor" className="text-accent-primary" />

      {/* Big smile */}
      <path
        d="M42 60 Q50 68 58 60"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
        className="text-accent-primary"
      />

      {/* Left arm waving */}
      <path
        d="M28 50 Q15 40 10 25"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
        className="text-accent-primary"
      />

      {/* Right arm waving */}
      <path
        d="M72 50 Q85 40 90 25"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
        className="text-accent-primary"
      />

      {/* Dancing legs */}
      <path
        d="M40 95 Q35 110 25 120"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
        className="text-accent-primary"
      />
      <ellipse cx="23" cy="123" rx="5" ry="3" fill="currentColor" className="text-accent-primary" />

      <path
        d="M60 95 Q70 110 80 115"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
        className="text-accent-primary"
      />
      <ellipse cx="82" cy="118" rx="5" ry="3" fill="currentColor" className="text-accent-primary" />

      {/* Steam with music notes */}
      <g className="animate-steam-music-1">
        <path
          d="M40 15 Q38 5 42 -2"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          fill="none"
          opacity="0.5"
          className="text-accent-secondary"
        />
        <circle cx="42" cy="-2" r="2" fill="currentColor" className="text-accent-secondary" />
      </g>

      <g className="animate-steam-music-2">
        <path
          d="M50 12 Q52 2 48 -5"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          fill="none"
          opacity="0.4"
          className="text-accent-secondary"
        />
        <circle cx="48" cy="-5" r="2" fill="currentColor" className="text-accent-secondary" />
      </g>

      <g className="animate-steam-music-3">
        <path
          d="M60 15 Q62 5 58 -2"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          fill="none"
          opacity="0.3"
          className="text-accent-secondary"
        />
        <circle cx="58" cy="-2" r="2" fill="currentColor" className="text-accent-secondary" />
      </g>
    </svg>
  );
}
