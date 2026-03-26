import type { ReactNode } from "react";

interface SpeakerDoodleProps {
  className?: string;
}

export function SpeakerDoodle({ className = "" }: SpeakerDoodleProps): ReactNode {
  return (
    <svg
      viewBox="0 0 100 140"
      fill="none"
      className={`animate-bounce-excited ${className}`}
      aria-hidden="true"
    >
      {/* Speaker body */}
      <rect
        x="15"
        y="10"
        width="70"
        height="90"
        rx="8"
        fill="currentColor"
        fillOpacity="0.15"
        stroke="currentColor"
        strokeWidth="2.5"
        className="text-accent-primary"
      />

      {/* Tweeter (small speaker) */}
      <circle
        cx="50"
        cy="35"
        r="12"
        fill="currentColor"
        fillOpacity="0.2"
        stroke="currentColor"
        strokeWidth="2"
        className="text-accent-primary"
      />
      <circle
        cx="50"
        cy="35"
        r="6"
        fill="currentColor"
        fillOpacity="0.4"
        className="text-accent-primary"
      />

      {/* Woofer (big speaker) */}
      <circle
        cx="50"
        cy="70"
        r="22"
        fill="currentColor"
        fillOpacity="0.2"
        stroke="currentColor"
        strokeWidth="2"
        className="text-accent-primary"
      />
      <circle
        cx="50"
        cy="70"
        r="14"
        fill="currentColor"
        fillOpacity="0.3"
        stroke="currentColor"
        strokeWidth="1.5"
        className="text-accent-primary"
      />
      <circle cx="50" cy="70" r="6" fill="currentColor" className="text-accent-primary" />

      {/* Excited eyes */}
      <path
        d="M38 18 L42 22 M42 18 L38 22"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        className="text-accent-primary"
      />
      <path
        d="M58 18 L62 22 M62 18 L58 22"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        className="text-accent-primary"
      />

      {/* Big excited mouth */}
      <ellipse
        cx="50"
        cy="100"
        rx="8"
        ry="10"
        fill="currentColor"
        className="text-accent-primary"
      />

      {/* Sound waves */}
      <g className="animate-sound-wave-1">
        <path
          d="M5 35 Q-5 50 5 65"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          fill="none"
          className="text-accent-secondary"
        />
      </g>
      <g className="animate-sound-wave-2">
        <path
          d="M95 35 Q105 50 95 65"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          fill="none"
          className="text-accent-secondary"
        />
      </g>
      <g className="animate-sound-wave-3">
        <path
          d="M-2 25 Q-15 50 -2 75"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          fill="none"
          className="text-accent-secondary"
        />
      </g>
      <g className="animate-sound-wave-4">
        <path
          d="M102 25 Q115 50 102 75"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          fill="none"
          className="text-accent-secondary"
        />
      </g>

      {/* Little feet */}
      <path
        d="M35 100 Q35 115 30 125"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
        className="text-accent-primary"
      />
      <ellipse cx="28" cy="128" rx="5" ry="3" fill="currentColor" className="text-accent-primary" />

      <path
        d="M65 100 Q65 115 70 125"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
        className="text-accent-primary"
      />
      <ellipse cx="72" cy="128" rx="5" ry="3" fill="currentColor" className="text-accent-primary" />
    </svg>
  );
}
