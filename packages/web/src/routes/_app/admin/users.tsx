import type { AdminUserRow } from "@music-player/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { ShieldCheck } from "lucide-react";
import type { ChangeEvent, ReactNode } from "react";
import { useState } from "react";
import { AdminNav } from "../../../components/AdminNav.js";
import { PeopleDoodle, SearchDoodle } from "../../../components/doodles/index.js";
import { PageWrapper } from "../../../components/PageWrapper.js";
import { RouteErrorFallback } from "../../../components/RouteErrorFallback.js";
import { Toggle } from "../../../components/Toggle.js";
import { listUsers, requireAdmin, setAdmin } from "../../../lib/admin.js";

export const Route = createFileRoute("/_app/admin/users")({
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
  component: UsersPage,
});

// ── User Row ──────────────────────────────────────────────────────────

interface UserRowProps {
  user: AdminUserRow;
  isSuperAdmin: boolean;
  onToggle: (slackId: string, isAdmin: boolean) => void;
  isPending: boolean;
}

function UserRow({ user, isSuperAdmin, onToggle, isPending }: UserRowProps): ReactNode {
  return (
    <div className="flex items-center gap-4 rounded-lg bg-surface-elevated px-4 py-3">
      {/* Avatar */}
      <div className="h-9 w-9 shrink-0 overflow-hidden rounded-full bg-surface-hover">
        {user.avatar_url ? (
          <img
            src={user.avatar_url}
            alt={user.display_name}
            className="h-full w-full object-cover"
          />
        ) : null}
      </div>

      {/* Name + email */}
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className="flex items-center gap-2">
          <span className="truncate text-sm font-semibold text-text-primary">
            {user.display_name}
          </span>
          {isSuperAdmin && (
            <span className="flex items-center gap-1 rounded-full bg-green-accent/15 px-2 py-0.5 text-xs-plus font-semibold text-green-accent">
              <ShieldCheck size={11} />
              Super Admin
            </span>
          )}
        </div>
        {user.email ? <span className="truncate text-xs text-text-muted">{user.email}</span> : null}
      </div>

      {/* Admin toggle */}
      <div className="flex shrink-0 items-center gap-3">
        <span className="text-xs text-text-secondary">{user.is_admin ? "Admin" : "User"}</span>
        <Toggle
          checked={user.is_admin}
          onChange={() => onToggle(user.slack_id, !user.is_admin)}
          disabled={isSuperAdmin || isPending}
          label={`${user.is_admin ? "Remove admin from" : "Make admin"} ${user.display_name}`}
        />
      </div>
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────

function UsersPage(): ReactNode {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [pendingSlackId, setPendingSlackId] = useState<string | null>(null);

  const { data: users = [] } = useQuery({
    queryKey: ["admin-users"],
    queryFn: () => listUsers(),
  });

  const toggleMutation = useMutation({
    mutationFn: (vars: { target_slack_id: string; is_admin: boolean }) => setAdmin({ data: vars }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-users"] });
    },
    onError: (err: Error) => {
      console.error("Failed to update admin status:", err);
    },
    onSettled: () => {
      setPendingSlackId(null);
    },
  });

  const filtered = search.trim()
    ? users.filter(
        (u) =>
          u.display_name.toLowerCase().includes(search.toLowerCase()) ||
          (u.email ?? "").toLowerCase().includes(search.toLowerCase()),
      )
    : users;

  function handleToggle(slackId: string, isAdmin: boolean): void {
    setPendingSlackId(slackId);
    toggleMutation.mutate({ target_slack_id: slackId, is_admin: isAdmin });
  }

  const { user: currentUser } = Route.useRouteContext();

  return (
    <PageWrapper title="User Management" subtitle="Manage user roles and permissions">
      <AdminNav />

      {/* Search */}
      <div className="flex w-full sm:max-w-sm">
        <input
          type="text"
          value={search}
          onChange={(e: ChangeEvent<HTMLInputElement>) => setSearch(e.target.value)}
          placeholder="Search by name or email..."
          aria-label="Search users by name or email"
          className="w-full rounded-lg bg-surface px-4 py-2.5 text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-1 focus:ring-green-accent"
        />
      </div>

      {/* User list */}
      <div className="flex flex-1 flex-col gap-3 overflow-hidden rounded-xl bg-surface p-6">
        <div className="flex items-center justify-between">
          <h2 className="font-jakarta text-lg font-bold text-text-primary">All Users</h2>
          <span className="text-sm-plus text-text-muted">
            {filtered.length} user{filtered.length !== 1 ? "s" : ""}
          </span>
        </div>

        <div className="flex flex-col gap-1.5 overflow-y-auto">
          {filtered.length === 0 && (
            <div className="flex flex-col items-center gap-3 py-8">
              {search ? (
                <SearchDoodle className="h-20 w-20 text-accent-primary/50" />
              ) : (
                <PeopleDoodle className="h-20 w-24 text-accent-primary/50" />
              )}
              <p className="text-sm-plus text-text-muted">
                {search ? "No users match your search." : "No users found."}
              </p>
            </div>
          )}
          {filtered.map((user) => {
            const isSuperAdmin = user.slack_id === currentUser?.slack_id && user.is_admin;

            return (
              <UserRow
                key={user.slack_id}
                user={user}
                isSuperAdmin={isSuperAdmin}
                onToggle={handleToggle}
                isPending={pendingSlackId === user.slack_id}
              />
            );
          })}
        </div>
      </div>
    </PageWrapper>
  );
}
