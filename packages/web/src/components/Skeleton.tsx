import type { ReactNode } from "react";
import { LoadingDotsDoodle } from "./doodles/LoadingDotsDoodle.js";

interface SkeletonProps {
  className?: string;
}

export function Skeleton({ className = "" }: SkeletonProps): ReactNode {
  return <div className={`animate-pulse rounded-lg bg-surface-elevated ${className}`} />;
}

export function SkeletonWithDoodle(): ReactNode {
  return (
    <div className="flex flex-col items-center gap-4 py-8">
      <LoadingDotsDoodle />
      <Skeleton className="h-4 w-32" />
    </div>
  );
}
