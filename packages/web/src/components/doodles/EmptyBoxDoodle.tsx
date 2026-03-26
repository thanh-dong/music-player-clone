import type { ReactNode } from "react";

interface EmptyBoxDoodleProps {
  className?: string;
}

export function EmptyBoxDoodle({ className = "" }: EmptyBoxDoodleProps): ReactNode {
  return (
    <svg
      viewBox="0 0 120 120"
      fill="none"
      className={`animate-sway ${className}`}
      aria-hidden="true"
    >
      {/* Box body */}
      <path
        d="M20 40 L60 20 L100 40 L100 85 L60 105 L20 85 Z"
        fill="currentColor"
        fillOpacity="0.1"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinejoin="round"
        className="text-accent-primary"
      />

      {/* Box top flaps (open) */}
      <path
        d="M20 40 L40 25"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        className="text-accent-primary"
      />
      <path
        d="M100 40 L80 25"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        className="text-accent-primary"
      />

      {/* Box front face detail */}
      <path
        d="M20 40 L60 60 L100 40"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        fill="none"
        opacity="0.4"
        className="text-accent-primary"
      />
      <path
        d="M60 60 L60 105"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        opacity="0.4"
        className="text-accent-primary"
      />

      {/* Sad face on the box */}
      <circle cx="45" cy="75" r="2" fill="currentColor" className="text-accent-primary" />
      <circle cx="75" cy="75" r="2" fill="currentColor" className="text-accent-primary" />

      {/* Sad mouth */}
      <path
        d="M52 85 Q60 80 68 85"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        fill="none"
        className="text-accent-primary"
      />

      {/* Little dust particles floating out */}
      <g className="animate-float-note-1">
        <circle
          cx="35"
          cy="30"
          r="2"
          fill="currentColor"
          opacity="0.4"
          className="text-accent-secondary"
        />
      </g>
      <g className="animate-float-note-2">
        <circle
          cx="85"
          cy="25"
          r="1.5"
          fill="currentColor"
          opacity="0.3"
          className="text-accent-secondary"
        />
      </g>
      <g className="animate-steam-1">
        <circle
          cx="50"
          cy="15"
          r="1"
          fill="currentColor"
          opacity="0.5"
          className="text-accent-secondary"
        />
      </g>

      {/* Little legs */}
      <path
        d="M35 95 Q32 105 28 112"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
        className="text-accent-primary"
      />
      <ellipse
        cx="26"
        cy="114"
        rx="4"
        ry="2.5"
        fill="currentColor"
        className="text-accent-primary"
      />

      <path
        d="M85 95 Q88 105 92 112"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
        className="text-accent-primary"
      />
      <ellipse
        cx="94"
        cy="114"
        rx="4"
        ry="2.5"
        fill="currentColor"
        className="text-accent-primary"
      />
    </svg>
  );
}
