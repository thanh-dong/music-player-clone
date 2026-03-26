import { createFileRoute, redirect } from "@tanstack/react-router";
import { Play } from "lucide-react";
import type { ReactNode } from "react";
import {
  MusicNoteDoodle,
  PartyLightsDoodle,
  PeopleDoodle,
  ThumbsUpDoodle,
  TrophyDoodle,
} from "../../components/doodles/index.js";
import { PageWrapper } from "../../components/PageWrapper.js";
import { RouteErrorFallback } from "../../components/RouteErrorFallback.js";
import { useGuidedDemo } from "../../lib/guided-demo-context.js";
import { PagePending } from "../_app.js";

export const Route = createFileRoute("/_app/devtool")({
  beforeLoad: ({ context }) => {
    if (!context.user?.demo_mode_enabled) {
      throw redirect({ to: "/" });
    }
  },
  errorComponent: RouteErrorFallback,
  pendingComponent: PagePending,
  component: DevToolPage,
});

interface FeatureCardProps {
  icon: ReactNode;
  title: string;
  description: string;
}

function FeatureCard({ icon, title, description }: FeatureCardProps): ReactNode {
  return (
    <div className="flex items-center gap-3 rounded-lg bg-surface-elevated px-4 py-2.5">
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface-hover text-green-accent">
        {icon}
      </div>
      <div className="flex flex-1 flex-col gap-0.5">
        <span className="text-sm font-semibold text-text-primary">{title}</span>
        <span className="text-xs-plus text-text-secondary">{description}</span>
      </div>
    </div>
  );
}

function DevToolPage(): ReactNode {
  const { openPicker } = useGuidedDemo();

  return (
    <PageWrapper title="DevTool" subtitle="Try SilentiumFM with sample data in a fresh sandbox">
      <div className="flex flex-col gap-4 lg:flex-row lg:gap-6">
        {/* Feature overview */}
        <div className="flex flex-1 flex-col gap-3 rounded-xl bg-surface p-6">
          <h2 className="font-jakarta text-lg font-bold text-text-primary">Demo Sandbox</h2>
          <p className="text-sm-plus text-text-secondary">
            Explore all features without affecting real data. Each launch creates a fresh sandbox
            with demo users, songs, votes, and achievements.
          </p>
          <div className="flex flex-col gap-1.5">
            <FeatureCard
              icon={<MusicNoteDoodle className="h-5 w-5" />}
              title="13 Real Songs"
              description="YouTube videos across pop, rock, hip-hop, k-pop, and more"
            />
            <FeatureCard
              icon={<PeopleDoodle className="h-5 w-5" />}
              title="6 Demo Users"
              description="Realistic profiles with varied activity levels"
            />
            <FeatureCard
              icon={<ThumbsUpDoodle className="h-5 w-5" />}
              title="Full Interactivity"
              description="Add songs, vote, flag, skip — all actions work"
            />
            <FeatureCard
              icon={<TrophyDoodle className="h-5 w-5" />}
              title="Achievements & Leaderboard"
              description="Pre-loaded points, streaks, and unlocked achievements"
            />
          </div>
        </div>

        {/* Launch panel */}
        <div className="flex w-full shrink-0 flex-col items-center justify-center gap-5 rounded-xl bg-surface p-6 lg:w-[320px]">
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-green-accent/10">
            <PartyLightsDoodle className="h-8 w-8 text-green-accent" />
          </div>
          <div className="flex flex-col items-center gap-1">
            <span className="font-jakarta text-lg font-bold text-text-primary">
              Ready to explore?
            </span>
            <span className="text-center text-sm-plus text-text-secondary">
              Launch a guided tour or free-roam the demo
            </span>
          </div>
          <button
            type="button"
            onClick={() => openPicker("devtool")}
            className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-green-accent px-6 py-3 text-sm font-semibold text-page-bg transition-opacity hover:opacity-90"
          >
            <Play size={18} />
            Launch Demo
          </button>
        </div>
      </div>
    </PageWrapper>
  );
}
