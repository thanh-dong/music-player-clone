import type { GuidedDemoFlowId } from "@music-player/shared";
import type { ReactNode } from "react";
import { useState } from "react";
import { startDemo, stopDemo } from "../lib/demo.js";
import { PENDING_FLOW_KEY, useGuidedDemo } from "../lib/guided-demo-context.js";
import { GUIDED_FLOWS } from "../lib/guided-demo-flows.js";
import {
  EmptyBoxDoodle,
  MusicNoteDoodle,
  ShieldDoodle,
  ThumbsUpDoodle,
  TrophyDoodle,
  VinylDoodle,
  WarningDoodle,
} from "./doodles/index.js";
import { ModalOverlay } from "./ModalOverlay.js";

interface DoodleIconProps {
  icon: string;
  className?: string;
}

function FlowDoodleIcon({ icon, className = "" }: DoodleIconProps): ReactNode {
  switch (icon) {
    case "music":
      return <MusicNoteDoodle className={className} />;
    case "thumbs-up":
      return <ThumbsUpDoodle className={className} />;
    case "trophy":
      return <TrophyDoodle className={className} />;
    case "flag":
      return <WarningDoodle className={className} />;
    case "shield-alert":
      return <ShieldDoodle className={className} />;
    case "ban":
      return <EmptyBoxDoodle className={className} />;
    default:
      return <MusicNoteDoodle className={className} />;
  }
}

interface GuidedDemoFlowPickerProps {
  isDemo: boolean;
}

export function GuidedDemoFlowPicker({ isDemo }: GuidedDemoFlowPickerProps): ReactNode {
  const { state, closePicker, startFlow } = useGuidedDemo();
  const [loading, setLoading] = useState(false);

  if (!state.isPickerOpen) return null;

  const isDevtoolSource = state.pickerSource === "devtool";

  async function handleSelect(flowId: GuidedDemoFlowId): Promise<void> {
    if (isDevtoolSource) {
      setLoading(true);
      try {
        await startDemo();
        sessionStorage.setItem(PENDING_FLOW_KEY, flowId);
        window.location.href = "/";
      } catch {
        setLoading(false);
      }
    } else {
      startFlow(flowId);
    }
  }

  async function handleDismiss(): Promise<void> {
    if (isDevtoolSource) {
      if (isDemo) {
        setLoading(true);
        try {
          await stopDemo();
          window.location.href = "/";
        } catch {
          setLoading(false);
        }
      } else {
        closePicker();
      }
    } else {
      closePicker();
    }
  }

  return (
    <ModalOverlay onClose={handleDismiss} label="Choose a demo flow">
      <div className="flex flex-col gap-5 rounded-xl bg-surface-elevated p-6">
        <div className="flex flex-col gap-1">
          <h2 className="font-jakarta text-lg font-bold text-text-primary">Guided Demo</h2>
          <p className="text-sm text-text-secondary">
            Choose a flow to see how SilentiumFM works step by step.
          </p>
        </div>

        <div className="flex max-h-[60vh] flex-col gap-2 overflow-y-auto">
          {GUIDED_FLOWS.map((flow) => {
            return (
              <button
                key={flow.id}
                type="button"
                disabled={loading}
                onClick={() => handleSelect(flow.id)}
                className="flex items-center gap-3 rounded-lg bg-surface-elevated px-4 py-2.5 text-left cursor-pointer transition-colors hover:bg-surface-hover disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface-hover text-green-accent">
                  <FlowDoodleIcon icon={flow.icon} className="h-5 w-5" />
                </div>
                <div className="flex flex-1 flex-col gap-0.5">
                  <span className="text-sm font-semibold text-text-primary">{flow.name}</span>
                  <span className="text-xs-plus text-text-secondary">{flow.description}</span>
                </div>
                <span className="shrink-0 font-mono text-xs-plus text-text-muted">
                  {flow.steps.length} steps
                </span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={handleDismiss}
          className="cursor-pointer rounded-lg bg-surface-hover px-4 py-2 text-sm text-text-secondary transition-colors hover:text-text-primary disabled:opacity-50"
        >
          {loading ? (
            <span className="inline-flex items-center gap-2">
              <VinylDoodle className="h-3.5 w-3.5 text-accent-primary" />
              {isDemo ? "Exiting..." : "Launching..."}
            </span>
          ) : (
            "Cancel"
          )}
        </button>
      </div>
    </ModalOverlay>
  );
}
