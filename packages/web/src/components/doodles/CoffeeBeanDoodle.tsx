import type { ReactNode } from "react";

interface CoffeeBeanDoodleProps {
  className?: string;
}

export function CoffeeBeanDoodle({ className = "" }: CoffeeBeanDoodleProps): ReactNode {
  return (
    <svg
      viewBox="0 0 200 240"
      fill="none"
      className={`animate-breathe ${className}`}
      aria-hidden="true"
    >
      {/* Coffee bean body - main oval */}
      <ellipse
        cx="100"
        cy="100"
        rx="55"
        ry="75"
        fill="currentColor"
        fillOpacity="0.15"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        className="text-accent-primary"
      />

      {/* Coffee bean center line */}
      <path
        d="M100 35 Q85 65 80 100 Q85 135 100 165"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
        className="text-accent-primary"
      />

      {/* Left eye (content closed eye) */}
      <path
        d="M75 85 Q80 88 85 85"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
        className="text-accent-primary"
      />

      {/* Right eye (content closed eye) */}
      <path
        d="M115 85 Q120 88 125 85"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
        className="text-accent-primary"
      />

      {/* Content smile */}
      <path
        d="M90 105 Q100 110 110 105"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
        className="text-accent-primary"
      />

      {/* Left arm - holding coffee cup */}
      <path
        d="M50 90 Q35 100 40 115"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        fill="none"
        className="text-accent-primary"
      />

      {/* Right arm - on hip */}
      <path
        d="M150 95 Q165 105 155 120"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        fill="none"
        className="text-accent-primary"
      />

      {/* Left leg */}
      <path
        d="M85 170 Q80 200 75 220"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        fill="none"
        className="text-accent-primary"
      />
      <ellipse cx="72" cy="225" rx="8" ry="4" fill="currentColor" className="text-accent-primary" />

      {/* Right leg */}
      <path
        d="M115 170 Q120 200 125 220"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        fill="none"
        className="text-accent-primary"
      />
      <ellipse
        cx="128"
        cy="225"
        rx="8"
        ry="4"
        fill="currentColor"
        className="text-accent-primary"
      />

      {/* Coffee cup */}
      <g transform="translate(15, 110)">
        {/* Cup body */}
        <path
          d="M10 0 L8 25 Q8 32 18 32 Q28 32 28 25 L26 0 Z"
          fill="currentColor"
          fillOpacity="0.2"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          className="text-accent-secondary"
        />
        {/* Cup rim */}
        <ellipse
          cx="18"
          cy="0"
          rx="8"
          ry="3"
          fill="currentColor"
          fillOpacity="0.3"
          stroke="currentColor"
          strokeWidth="1.5"
          className="text-accent-secondary"
        />
        {/* Cup handle */}
        <path
          d="M26 8 Q32 8 32 14 Q32 20 26 20"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          fill="none"
          className="text-accent-secondary"
        />
      </g>

      {/* Steam particles */}
      <g className="animate-steam-1">
        <path
          d="M30 100 Q32 90 30 80 Q28 70 30 60"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          fill="none"
          opacity="0.5"
          className="text-accent-secondary"
        />
      </g>
      <g className="animate-steam-2">
        <path
          d="M38 95 Q40 85 38 75 Q36 65 38 55"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          fill="none"
          opacity="0.4"
          className="text-accent-secondary"
        />
      </g>
      <g className="animate-steam-3">
        <path
          d="M46 100 Q48 90 46 80 Q44 70 46 60"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          fill="none"
          opacity="0.3"
          className="text-accent-secondary"
        />
      </g>
    </svg>
  );
}
