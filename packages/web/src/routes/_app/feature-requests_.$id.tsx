import type { FeatureRequestStatus } from "@music-player/shared";
import {
  FEATURE_REQUEST_DESCRIPTION_MAX,
  FEATURE_REQUEST_TITLE_MAX,
  REALTIME_POLL_INTERVAL_MS,
  SocketEvent,
} from "@music-player/shared";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate, useRouteContext } from "@tanstack/react-router";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, ChevronDown, ChevronUp, Pencil, Trash2 } from "lucide-react";
import type { FormEvent, ReactNode } from "react";
import { useCallback, useEffect, useState } from "react";
import { MarkdownContent } from "../../components/MarkdownContent.js";
import { MarkdownEditor } from "../../components/MarkdownEditor.js";
import { PageWrapper } from "../../components/PageWrapper.js";
import { RouteErrorFallback } from "../../components/RouteErrorFallback.js";
import {
  deleteFeatureRequest,
  getFeatureRequest,
  setFeatureRequestStatus,
  toggleFeatureRequestVote,
  updateFeatureRequest,
} from "../../lib/feature-requests.js";
import { socket } from "../../lib/socket.js";
import { PagePending } from "../_app.js";

export const Route = createFileRoute("/_app/feature-requests_/$id")({
  errorComponent: RouteErrorFallback,
  pendingComponent: PagePending,
  loader: async ({ params }) => {
    return getFeatureRequest({ data: { id: parseInt(params.id, 10) } });
  },
  component: FeatureRequestDetailPage,
});

// ── Constants ─────────────────────────────────────────────────────────

const STATUS_LABELS: Record<FeatureRequestStatus, string> = {
  open: "Open",
  in_progress: "In Progress",
  done: "Done",
  declined: "Declined",
};

const statusBadgeVariants: Record<FeatureRequestStatus, string> = {
  open: "bg-blue-500/15 text-blue-400",
  in_progress: "bg-amber-500/15 text-amber-400",
  done: "bg-green-500/15 text-green-400",
  declined: "bg-zinc-500/15 text-zinc-400",
};

// ── Page ──────────────────────────────────────────────────────────────

function FeatureRequestDetailPage(): ReactNode {
  const { id } = Route.useParams();
  const numericId = parseInt(id, 10);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { user } = useRouteContext({ from: "/_app" });

  const [editing, setEditing] = useState(false);
  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");

  const { data: request } = useSuspenseQuery({
    queryKey: ["feature-request", numericId],
    queryFn: () => getFeatureRequest({ data: { id: numericId } }),
    staleTime: REALTIME_POLL_INTERVAL_MS,
  });

  const handleFeatureRequestsUpdated = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ["feature-request", numericId] });
    queryClient.invalidateQueries({ queryKey: ["feature-requests"] });
  }, [queryClient, numericId]);

  useEffect(() => {
    socket.on(SocketEvent.FEATURE_REQUESTS_UPDATED, handleFeatureRequestsUpdated);
    return () => {
      socket.off(SocketEvent.FEATURE_REQUESTS_UPDATED, handleFeatureRequestsUpdated);
    };
  }, [handleFeatureRequestsUpdated]);

  const voteMutation = useMutation({
    mutationFn: toggleFeatureRequestVote,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["feature-request", numericId] });
      queryClient.invalidateQueries({ queryKey: ["feature-requests"] });
    },
  });

  const updateMutation = useMutation({
    mutationFn: updateFeatureRequest,
    onSuccess: () => {
      setEditing(false);
      queryClient.invalidateQueries({ queryKey: ["feature-request", numericId] });
      queryClient.invalidateQueries({ queryKey: ["feature-requests"] });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: deleteFeatureRequest,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["feature-requests"] });
      navigate({ to: "/feature-requests" });
    },
  });

  const statusMutation = useMutation({
    mutationFn: setFeatureRequestStatus,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["feature-request", numericId] });
      queryClient.invalidateQueries({ queryKey: ["feature-requests"] });
    },
  });

  async function handleVote(): Promise<void> {
    await voteMutation.mutateAsync({ data: { request_id: request.id } });
  }

  async function handleUpdate(e: FormEvent): Promise<void> {
    e.preventDefault();
    if (!editTitle.trim() || !editDescription.trim()) return;
    await updateMutation.mutateAsync({
      data: {
        id: request.id,
        title: editTitle.trim(),
        description: editDescription.trim(),
      },
    });
  }

  async function handleDelete(): Promise<void> {
    if (!confirm("Delete this feature request?")) return;
    await deleteMutation.mutateAsync({ data: { id: request.id } });
  }

  async function handleStatusChange(status: FeatureRequestStatus): Promise<void> {
    await statusMutation.mutateAsync({ data: { id: request.id, status } });
  }

  function startEditing(): void {
    setEditTitle(request.title);
    setEditDescription(request.description);
    setEditing(true);
  }

  const isAdmin = user?.is_admin ?? false;
  const canEditDelete = request.is_own || isAdmin;
  const canVote = !request.is_own;
  const relativeTime = formatRelativeTime(request.created_at);

  return (
    <PageWrapper title="Feature Request" subtitle="">
      <div className="flex w-full items-center justify-center">
        <div className="w-full space-y-6">
          {/* Back link */}
          <Link
            to="/feature-requests"
            className="inline-flex items-center gap-1.5 text-sm text-text-secondary transition-colors hover:text-text-primary"
          >
            <ArrowLeft size={16} />
            Back to Feature Requests
          </Link>

          {/* Main detail card */}
          <AnimatePresence mode="wait">
            {editing ? (
              <motion.form
                key="edit-form"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.15 }}
                onSubmit={handleUpdate}
                className="space-y-4 rounded-xl bg-surface p-6"
              >
                <div>
                  <label
                    htmlFor="edit-title"
                    className="mb-1 block text-xs font-medium text-text-secondary"
                  >
                    Title
                    <span className="ml-1 text-text-muted">
                      ({editTitle.length}/{FEATURE_REQUEST_TITLE_MAX})
                    </span>
                  </label>
                  <input
                    id="edit-title"
                    type="text"
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    maxLength={FEATURE_REQUEST_TITLE_MAX}
                    required
                    className="w-full rounded-lg border border-border bg-surface-elevated px-3 py-2 text-sm text-text-primary outline-none focus:border-green-accent"
                  />
                </div>
                <div>
                  <label
                    htmlFor="edit-description"
                    className="mb-1 block text-xs font-medium text-text-secondary"
                  >
                    Description
                  </label>
                  <MarkdownEditor
                    id="edit-description"
                    value={editDescription}
                    onChange={setEditDescription}
                    maxLength={FEATURE_REQUEST_DESCRIPTION_MAX}
                    placeholder="Describe the feature and why it would be useful. Supports **Markdown**."
                    rows={8}
                    required
                  />
                </div>
                <div className="flex gap-2">
                  <button
                    type="submit"
                    disabled={updateMutation.isPending}
                    className="rounded-lg bg-green-accent px-4 py-2 text-sm font-semibold text-page-bg transition-opacity hover:opacity-90 disabled:opacity-50"
                  >
                    {updateMutation.isPending ? "Saving..." : "Save Changes"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditing(false)}
                    className="rounded-lg px-4 py-2 text-sm text-text-secondary hover:text-text-primary"
                  >
                    Cancel
                  </button>
                  {updateMutation.error && (
                    <span className="self-center text-xs text-red-400">
                      {updateMutation.error instanceof Error
                        ? updateMutation.error.message
                        : "Failed to save"}
                    </span>
                  )}
                </div>
              </motion.form>
            ) : (
              <motion.div
                key="detail-view"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.15 }}
                className="rounded-xl bg-surface p-6"
              >
                {/* Header */}
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-xl font-bold text-text-primary">{request.title}</h2>
                      <span
                        className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ${statusBadgeVariants[request.status]}`}
                      >
                        {STATUS_LABELS[request.status]}
                      </span>
                    </div>

                    {/* Submitter info */}
                    <div className="flex items-center gap-2">
                      {request.submitter_avatar ? (
                        <img
                          src={request.submitter_avatar}
                          alt={request.submitter_name}
                          className="h-6 w-6 rounded-full"
                        />
                      ) : (
                        <div className="h-6 w-6 rounded-full bg-surface-elevated" />
                      )}
                      <span className="text-sm text-text-muted">
                        {request.submitter_name} &middot; {relativeTime}
                      </span>
                    </div>
                  </div>

                  {/* Vote button */}
                  <div className="flex shrink-0 flex-col items-center gap-1">
                    <button
                      type="button"
                      onClick={handleVote}
                      disabled={!canVote || voteMutation.isPending}
                      title={
                        canVote
                          ? request.user_voted
                            ? "Remove vote"
                            : "Upvote"
                          : "Can't vote on own request"
                      }
                      className={`flex h-10 w-10 items-center justify-center rounded-lg transition-colors ${
                        request.user_voted
                          ? "bg-green-accent/20 text-green-accent"
                          : canVote
                            ? "text-text-muted hover:bg-surface-elevated hover:text-text-primary"
                            : "cursor-default text-text-muted opacity-40"
                      }`}
                    >
                      {request.user_voted ? <ChevronDown size={20} /> : <ChevronUp size={20} />}
                    </button>
                    <span className="text-base font-semibold tabular-nums text-text-primary">
                      {request.vote_count}
                    </span>
                  </div>
                </div>

                {/* Divider */}
                <div className="my-5 border-t border-border" />

                {/* Description */}
                <div className="prose-sm">
                  <MarkdownContent content={request.description} className="text-text-secondary" />
                </div>

                {/* Actions */}
                {(canEditDelete || isAdmin) && (
                  <>
                    <div className="my-5 border-t border-border" />
                    <div className="flex flex-wrap items-center gap-3">
                      {canEditDelete && (
                        <>
                          <button
                            type="button"
                            onClick={startEditing}
                            className="flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-sm text-text-secondary transition-colors hover:bg-surface-elevated hover:text-text-primary"
                          >
                            <Pencil size={14} />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={handleDelete}
                            disabled={deleteMutation.isPending}
                            className="flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-sm text-text-secondary transition-colors hover:border-red-400/50 hover:text-red-400 disabled:opacity-50"
                          >
                            <Trash2 size={14} />
                            {deleteMutation.isPending ? "Deleting..." : "Delete"}
                          </button>
                        </>
                      )}

                      {/* Admin status control */}
                      {isAdmin && (
                        <select
                          value={request.status}
                          onChange={(e) =>
                            handleStatusChange(e.target.value as FeatureRequestStatus)
                          }
                          disabled={statusMutation.isPending}
                          className="ml-auto rounded-lg border border-border bg-surface-elevated px-3 py-1.5 text-sm text-text-secondary outline-none focus:border-green-accent"
                        >
                          <option value="open">Open</option>
                          <option value="in_progress">In Progress</option>
                          <option value="done">Done</option>
                          <option value="declined">Declined</option>
                        </select>
                      )}
                    </div>
                  </>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </PageWrapper>
  );
}

// ── Helpers ───────────────────────────────────────────────────────────

function formatRelativeTime(isoString: string): string {
  const diff = Date.now() - new Date(isoString).getTime();
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(isoString).toLocaleDateString();
}
