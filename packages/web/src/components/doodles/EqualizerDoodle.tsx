import type { ReactNode } from "react";

interface EqualizerDoodleProps {
  className?: string;
}

export function EqualizerDoodle({ className = "" }: EqualizerDoodleProps): ReactNode {
  return (
    <svg viewBox="0 0 120 100" fill="none" className={`${className}`} aria-hidden="true">
      {/* Bar 1 - Left */}
      <g className="animate-equalizer-1">
        <rect
          x="15"
          y="30"
          width="15"
          height="40"
          rx="3"
          fill="currentColor"
          fillOpacity="0.3"
          stroke="currentColor"
          strokeWidth="1.5"
          className="text-accent-primary"
        />
        {/* Face */}
        <circle cx="22" cy="45" r="1.5" fill="currentColor" className="text-accent-primary" />
        <circle cx="22" cy="55" r="1.5" fill="currentColor" className="text-accent-primary" />
        <path
          d="M19 50 Q22 52 25 50"
          stroke="currentColor"
          strokeWidth="1"
          strokeLinecap="round"
          fill="none"
          className="text-accent-primary"
        />
      </g>

      {/* Bar 2 - Center (tallest) */}
      <g className="animate-equalizer-2">
        <rect
          x="45"
          y="15"
          width="30"
          height="70"
          rx="4"
          fill="currentColor"
          fillOpacity="0.25"
          stroke="currentColor"
          strokeWidth="2"
          className="text-accent-primary"
        />
        {/* Face */}
        <circle cx="55" cy="40" r="2" fill="currentColor" className="text-accent-primary" />
        <circle cx="65" cy="40" r="2" fill="currentColor" className="text-accent-primary" />
        <path
          d="M55 55 Q60 62 65 55"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          fill="none"
          className="text-accent-primary"
        />
        {/* Arms */}
        <path
          d="M45 50 Q35 45 30 35"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          fill="none"
          className="text-accent-primary"
        />
        <path
          d="M75 50 Q85 45 90 35"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          fill="none"
          className="text-accent-primary"
        />
      </g>

      {/* Bar 3 - Right */}
      <g className="animate-equalizer-3">
        <rect
          x="90"
          y="35"
          width="15"
          height="30"
          rx="3"
          fill="currentColor"
          fillOpacity="0.3"
          stroke="currentColor"
          strokeWidth="1.5"
          className="text-accent-primary"
        />
        {/* Face */}
        <circle cx="97" cy="45" r="1.5" fill="currentColor" className="text-accent-primary" />
        <circle cx="97" cy="55" r="1.5" fill="currentColor" className="text-accent-primary" />
        <path
          d="M94 50 Q97 52 100 50"
          stroke="currentColor"
          strokeWidth="1"
          strokeLinecap="round"
          fill="none"
          className="text-accent-primary"
        />
      </g>
    </svg>
  );
}
