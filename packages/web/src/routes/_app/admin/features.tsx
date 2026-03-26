import type { FeatureFlag } from "@music-player/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { AdminNav } from "../../../components/AdminNav.js";
import { PageWrapper } from "../../../components/PageWrapper.js";
import { RouteErrorFallback } from "../../../components/RouteErrorFallback.js";
import { requireAdmin } from "../../../lib/admin.js";
import { fetchFeatureFlags, toggleFeatureFlag } from "../../../lib/feature-flags.js";

export const Route = createFileRoute("/_app/admin/features")({
  errorComponent: RouteErrorFallback,
  beforeLoad: async ({ context }) => {
    if (!context.user?.is_admin) {
      throw redirect({ to: "/" });
    }
    const result = await requireAdmin();
    if (!result) {
      throw redirect({ to: "/" });
    }
  },
  component: FeaturesPage,
});

function FeaturesPage(): ReactNode {
  const queryClient = useQueryClient();
  const router = useRouter();

  const { data: flags = [], isLoading } = useQuery({
    queryKey: ["admin-feature-flags"],
    queryFn: () => fetchFeatureFlags(),
    staleTime: 0,
  });

  const toggleMutation = useMutation({
    mutationFn: (vars: { key: string; enabled: boolean }) => toggleFeatureFlag({ data: vars }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-feature-flags"] });
      // Re-run root beforeLoad so router context (AuthUser) picks up the
      // updated demo_mode_enabled flag and the sidebar updates immediately.
      router.invalidate();
    },
  });

  return (
    <PageWrapper title="Feature Flags" subtitle="Toggle features on or off for all users">
      <AdminNav />

      <div className="flex flex-col gap-3 pt-4">
        {isLoading ? (
          <div className="text-sm text-text-muted">Loading…</div>
        ) : (
          flags.map((flag) => (
            <FeatureFlagCard
              key={flag.key}
              flag={flag}
              isPending={toggleMutation.isPending && toggleMutation.variables?.key === flag.key}
              onToggle={(enabled) => toggleMutation.mutate({ key: flag.key, enabled })}
            />
          ))
        )}
      </div>
    </PageWrapper>
  );
}

interface FeatureFlagCardProps {
  flag: FeatureFlag;
  isPending: boolean;
  onToggle: (enabled: boolean) => void;
}

function FeatureFlagCard({ flag, isPending, onToggle }: FeatureFlagCardProps): ReactNode {
  return (
    <div className="flex items-center justify-between gap-4 rounded-xl bg-surface p-4">
      <div className="flex flex-col gap-0.5">
        <span className="text-sm font-semibold text-text-primary">{flag.label}</span>
        <span className="text-xs text-text-secondary">{flag.description}</span>
      </div>

      <button
        type="button"
        role="switch"
        aria-checked={flag.enabled}
        aria-label={`Toggle ${flag.label}`}
        disabled={isPending}
        onClick={() => onToggle(!flag.enabled)}
        className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-accent disabled:cursor-not-allowed disabled:opacity-50 ${
          flag.enabled ? "bg-green-accent" : "bg-border"
        }`}
      >
        <span
          className={`inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform duration-200 ${
            flag.enabled ? "translate-x-6" : "translate-x-1"
          }`}
        />
      </button>
    </div>
  );
}
