import type { ReactNode } from "react";

interface SleepyHeadphonesDoodleProps {
  className?: string;
}

export function SleepyHeadphonesDoodle({ className = "" }: SleepyHeadphonesDoodleProps): ReactNode {
  return (
    <svg
      viewBox="0 0 140 120"
      fill="none"
      className={`animate-sway ${className}`}
      aria-hidden="true"
    >
      {/* Headband */}
      <path
        d="M30 60 Q30 15 70 15 Q110 15 110 60"
        stroke="currentColor"
        strokeWidth="4"
        strokeLinecap="round"
        fill="none"
        className="text-accent-primary"
      />

      {/* Left ear cup */}
      <ellipse
        cx="25"
        cy="65"
        rx="15"
        ry="20"
        fill="currentColor"
        fillOpacity="0.2"
        stroke="currentColor"
        strokeWidth="2"
        className="text-accent-primary"
      />

      {/* Right ear cup */}
      <ellipse
        cx="115"
        cy="65"
        rx="15"
        ry="20"
        fill="currentColor"
        fillOpacity="0.2"
        stroke="currentColor"
        strokeWidth="2"
        className="text-accent-primary"
      />

      {/* Left eye (sleeping) */}
      <path
        d="M40 55 Q45 58 50 55"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        fill="none"
        className="text-accent-primary"
      />

      {/* Right eye (sleeping) */}
      <path
        d="M90 55 Q95 58 100 55"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        fill="none"
        className="text-accent-primary"
      />

      {/* Tiny mouth */}
      <circle cx="70" cy="70" r="1.5" fill="currentColor" className="text-accent-primary" />

      {/* Zzz bubbles */}
      <g className="animate-zzz-1">
        <text
          x="110"
          y="25"
          fill="currentColor"
          className="text-accent-secondary"
          fontSize="10"
          fontFamily="sans-serif"
        >
          Z
        </text>
      </g>
      <g className="animate-zzz-2">
        <text
          x="120"
          y="15"
          fill="currentColor"
          className="text-accent-secondary"
          fontSize="8"
          fontFamily="sans-serif"
        >
          z
        </text>
      </g>
      <g className="animate-zzz-3">
        <text
          x="128"
          y="8"
          fill="currentColor"
          className="text-accent-secondary"
          fontSize="6"
          fontFamily="sans-serif"
        >
          z
        </text>
      </g>

      {/* Little feet */}
      <path
        d="M55 95 Q55 105 50 110"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
        className="text-accent-primary"
      />
      <ellipse
        cx="48"
        cy="112"
        rx="4"
        ry="2.5"
        fill="currentColor"
        className="text-accent-primary"
      />

      <path
        d="M85 95 Q85 105 90 110"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
        className="text-accent-primary"
      />
      <ellipse
        cx="92"
        cy="112"
        rx="4"
        ry="2.5"
        fill="currentColor"
        className="text-accent-primary"
      />
    </svg>
  );
}
