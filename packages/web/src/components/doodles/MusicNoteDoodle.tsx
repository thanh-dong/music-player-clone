import type { ReactNode } from "react";

interface MusicNoteDoodleProps {
  className?: string;
}

export function MusicNoteDoodle({ className = "" }: MusicNoteDoodleProps): ReactNode {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={`animate-bounce-gentle ${className}`}
      aria-hidden="true"
    >
      <path
        d="M9 18V5l12-2v13"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="text-accent-primary"
      />
      <circle cx="6" cy="18" r="3" fill="currentColor" className="text-accent-primary" />
      <circle cx="18" cy="16" r="3" fill="currentColor" className="text-accent-primary" />
    </svg>
  );
}
