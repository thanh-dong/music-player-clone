import { useRouter } from "@tanstack/react-router";
import { RefreshCw } from "lucide-react";
import type { ReactNode } from "react";
import { useCallback } from "react";
import { Doodle } from "./Doodle.js";

interface RouteErrorFallbackProps {
  error: Error;
  reset: () => void;
}

export function RouteErrorFallback({ error, reset }: Readonly<RouteErrorFallbackProps>): ReactNode {
  const router = useRouter();

  const handleRetry = useCallback((): void => {
    reset();
    router.invalidate();
  }, [reset, router]);

  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 px-4 py-12 text-center">
      <Doodle name="sad-headphone" size={100} />
      <div className="flex flex-col gap-1.5">
        <h2 className="text-lg font-semibold text-text-primary">Something went wrong</h2>
        <p className="max-w-sm text-sm text-text-secondary">
          {error.message || "An unexpected error occurred while loading this page."}
        </p>
      </div>
      <button
        type="button"
        onClick={handleRetry}
        className="flex cursor-pointer items-center gap-2 rounded-lg bg-green-accent px-4 py-2 text-sm font-semibold text-page-bg transition-colors hover:bg-green-hover"
      >
        <RefreshCw size={14} />
        Try Again
      </button>
    </div>
  );
}
