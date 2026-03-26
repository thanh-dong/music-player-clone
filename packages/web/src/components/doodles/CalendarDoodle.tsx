import type { ReactNode } from "react";

interface CalendarDoodleProps {
  className?: string;
}

export function CalendarDoodle({ className = "" }: CalendarDoodleProps): ReactNode {
  return (
    <svg
      viewBox="0 0 120 130"
      fill="none"
      className={`animate-breathe ${className}`}
      aria-hidden="true"
    >
      {/* Calendar body */}
      <rect
        x="15"
        y="30"
        width="90"
        height="85"
        rx="8"
        fill="currentColor"
        fillOpacity="0.12"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        className="text-accent-primary"
      />

      {/* Calendar top bar */}
      <rect
        x="15"
        y="30"
        width="90"
        height="25"
        rx="8"
        fill="currentColor"
        fillOpacity="0.2"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        className="text-accent-primary"
      />
      <line
        x1="15"
        y1="55"
        x2="105"
        y2="55"
        stroke="currentColor"
        strokeWidth="2.5"
        className="text-accent-primary"
      />

      {/* Hanging rings */}
      <ellipse
        cx="35"
        cy="25"
        rx="6"
        ry="10"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        className="text-accent-primary"
      />
      <ellipse
        cx="85"
        cy="25"
        rx="6"
        ry="10"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        className="text-accent-primary"
      />

      {/* Calendar grid dots representing days */}
      <g opacity="0.5">
        <circle cx="32" cy="72" r="3" fill="currentColor" className="text-accent-secondary" />
        <circle cx="50" cy="72" r="3" fill="currentColor" className="text-accent-secondary" />
        <circle cx="68" cy="72" r="3" fill="currentColor" className="text-accent-secondary" />
        <circle cx="86" cy="72" r="3" fill="currentColor" className="text-accent-secondary" />

        <circle cx="32" cy="88" r="3" fill="currentColor" className="text-accent-secondary" />
        <circle cx="50" cy="88" r="3" fill="currentColor" className="text-accent-secondary" />
        <circle cx="68" cy="88" r="3" fill="currentColor" className="text-accent-secondary" />
        <circle cx="86" cy="88" r="3" fill="currentColor" className="text-accent-secondary" />

        <circle cx="32" cy="104" r="3" fill="currentColor" className="text-accent-secondary" />
        <circle cx="50" cy="104" r="3" fill="currentColor" className="text-accent-secondary" />
        <circle cx="68" cy="104" r="3" fill="currentColor" className="text-accent-secondary" />
      </g>

      {/* Highlighted day (today) */}
      <circle
        cx="86"
        cy="104"
        r="6"
        fill="currentColor"
        fillOpacity="0.3"
        stroke="currentColor"
        strokeWidth="1.5"
        className="text-accent-secondary animate-pulse-scale"
      />

      {/* Music note decoration */}
      <g className="animate-float-note-1" opacity="0.6">
        <path
          d="M100 15 L100 8 M100 15 Q105 15 105 10 Q105 5 100 5"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          fill="none"
          className="text-accent-secondary"
        />
      </g>
    </svg>
  );
}
