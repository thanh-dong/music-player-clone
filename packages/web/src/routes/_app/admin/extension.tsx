import { createFileRoute } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { LightbulbDoodle } from "../../../components/doodles/index.js";
import { RouteErrorFallback } from "../../../components/RouteErrorFallback.js";

export const Route = createFileRoute("/_app/admin/extension")({
  errorComponent: RouteErrorFallback,
  component: ExtensionPage,
});

function ExtensionPage(): ReactNode {
  return (
    <>
      <div className="flex items-center justify-between">
        <div className="flex flex-col gap-1">
          <h1 className="font-jakarta text-xl-plus font-bold text-text-primary">
            Browser Extension
          </h1>
          <p className="text-sm-plus text-text-secondary">
            Install the extension on the music machine's browser to play songs from the queue
          </p>
        </div>
      </div>
      <div className="flex flex-1 flex-col items-center justify-center gap-4 rounded-xl bg-surface py-12">
        <LightbulbDoodle className="h-16 w-16 text-accent-primary/70" />
        <p className="text-text-muted">Extension setup coming soon</p>
        <p className="text-sm text-text-secondary">Something exciting is in the works!</p>
      </div>
    </>
  );
}
