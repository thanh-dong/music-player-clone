import type { ReactNode } from "react";

interface LoadingDotsDoodleProps {
  className?: string;
}

export function LoadingDotsDoodle({ className = "" }: LoadingDotsDoodleProps): ReactNode {
  return (
    <div className={`flex items-center gap-1 ${className}`} aria-hidden="true">
      <span className="h-2 w-2 animate-bounce rounded-full bg-accent-primary [animation-delay:-0.3s]" />
      <span className="h-2 w-2 animate-bounce rounded-full bg-accent-primary [animation-delay:-0.15s]" />
      <span className="h-2 w-2 animate-bounce rounded-full bg-accent-primary" />
    </div>
  );
}
