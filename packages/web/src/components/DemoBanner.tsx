import { Play, X } from "lucide-react";
import type { ReactNode } from "react";
import { useState } from "react";
import { stopDemo } from "../lib/demo.js";
import { useGuidedDemo } from "../lib/guided-demo-context.js";
import { StarDoodle } from "./doodles/index.js";

export function DemoBanner(): ReactNode {
  const { openPicker } = useGuidedDemo();
  const [exiting, setExiting] = useState(false);

  async function handleExit(): Promise<void> {
    setExiting(true);
    try {
      await stopDemo();
      window.location.href = "/";
    } catch {
      setExiting(false);
    }
  }

  return (
    <div className="fixed top-0 right-0 left-0 z-50 flex items-center justify-center gap-2 bg-yellow-accent px-4 py-2">
      <StarDoodle className="h-5 w-5 text-page-bg/80" />
      <span className="text-sm font-semibold text-page-bg">
        Demo Mode — You're using sample data
      </span>
      <button
        type="button"
        onClick={() => openPicker()}
        className="ml-2 inline-flex cursor-pointer items-center gap-1 rounded bg-orange-accent px-2 py-0.5 text-xs font-medium text-text-primary transition-colors hover:opacity-90"
      >
        <Play size={10} />
        Guided Tour
      </button>
      <button
        type="button"
        onClick={handleExit}
        disabled={exiting}
        className="ml-2 inline-flex cursor-pointer items-center gap-1 rounded bg-orange-accent px-2 py-0.5 text-xs font-medium text-text-primary transition-colors hover:opacity-90 disabled:opacity-50"
      >
        <X size={12} />
        {exiting ? "Exiting..." : "Exit Demo"}
      </button>
    </div>
  );
}
