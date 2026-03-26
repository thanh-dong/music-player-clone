import { createFileRoute, Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

export const Route = createFileRoute("/not-found")({
  component: NotFoundPage,
});

export function NotFoundPage(): ReactNode {
  return (
    <div className="fixed inset-0 z-[100] flex flex-col items-center justify-center gap-8 bg-page-bg px-4 text-center">
      {/* Logo */}
      <div className="flex items-center gap-1">
        <span className="font-serif text-4xl tracking-tight text-text-primary">silentium.fm</span>
        <div className="mt-2 flex flex-col gap-1">
          <span className="h-2 w-2 rounded-full bg-green-accent" />
          <span className="h-1.5 w-1.5 rounded-full bg-amber-accent" />
        </div>
      </div>

      <div className="flex flex-col items-center gap-2">
        <span className="select-none font-mono text-7xl font-bold text-text-primary/10">404</span>
        <h1 className="text-xl font-semibold text-text-primary">Page not found</h1>
        <p className="max-w-xs text-sm text-text-secondary">
          This track doesn't exist in the queue.
        </p>
      </div>

      <Link
        to="/"
        className="rounded-lg bg-green-accent px-6 py-2.5 text-sm font-semibold text-black transition-opacity hover:opacity-80"
      >
        Back to queue
      </Link>
    </div>
  );
}
