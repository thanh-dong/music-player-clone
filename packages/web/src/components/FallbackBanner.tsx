import type { ReactNode } from "react";
import { CalendarDoodle } from "./doodles/index.js";

export interface FallbackBannerProps {
  fallbackDate: string | null;
}

export function FallbackBanner({ fallbackDate }: FallbackBannerProps): ReactNode {
  return (
    <div className="flex items-center gap-2 rounded-lg bg-surface-elevated px-4 py-2.5">
      <CalendarDoodle className="h-4 w-4 text-yellow-accent" />
      <span className="text-xs text-text-secondary">
        Queue is empty — playing yesterday's favorites
        {fallbackDate ? ` (${fallbackDate})` : ""}
      </span>
    </div>
  );
}
