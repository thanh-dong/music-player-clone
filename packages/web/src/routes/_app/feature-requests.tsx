import type { FeatureRequest, FeatureRequestStatus } from "@music-player/shared";
import {
  FEATURE_REQUEST_DESCRIPTION_MAX,
  FEATURE_REQUEST_TITLE_MAX,
  REALTIME_POLL_INTERVAL_MS,
  SocketEvent,
} from "@music-player/shared";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate, useRouteContext } from "@tanstack/react-router";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown, ChevronRight, ChevronUp, Plus, X } from "lucide-react";
import type { FormEvent, ReactNode } from "react";
import { useCallback, useEffect, useState } from "react";
import { LightbulbDoodle } from "../../components/doodles/index.js";
import { MarkdownEditor } from "../../components/MarkdownEditor.js";
import { PageWrapper } from "../../components/PageWrapper.js";
import { RouteErrorFallback } from "../../components/RouteErrorFallback.js";
import {
  createFeatureRequest,
  listFeatureRequests,
  toggleFeatureRequestVote,
} from "../../lib/feature-requests.js";
import { socket } from "../../lib/socket.js";
import { PagePending } from "../_app.js";

export const Route = createFileRoute("/_app/feature-requests")({
  errorComponent: RouteErrorFallback,
  pendingComponent: PagePending,
  loader: () => listFeatureRequests(),
  component: FeatureRequestsPage,
});

// ── Constants ─────────────────────────────────────────────────────────

type FilterTab = "all" | FeatureRequestStatus;

const FILTER_TABS: { label: string; value: FilterTab }[] = [
  { label: "All", value: "all" },
  { label: "Open", value: "open" },
  { label: "In Progress", value: "in_progress" },
  { label: "Done", value: "done" },
  { label: "Declined", value: "declined" },
];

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

const tabVariants: Record<"active" | "inactive", string> = {
  active: "bg-green-accent text-page-bg font-semibold",
  inactive: "text-text-secondary hover:text-text-primary font-medium",
};

// ── Page ──────────────────────────────────────────────────────────────

function FeatureRequestsPage(): ReactNode {
  const queryClient = useQueryClient();
  const { user } = useRouteContext({ from: "/_app" });
  const [activeFilter, setActiveFilter] = useState<FilterTab>("all");
  const [showForm, setShowForm] = useState(false);

  const { data: requests } = useSuspenseQuery({
    queryKey: ["feature-requests"],
    queryFn: () => listFeatureRequests(),
    staleTime: REALTIME_POLL_INTERVAL_MS,
  });

  const handleFeatureRequestsUpdated = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ["feature-requests"] });
  }, [queryClient]);

  useEffect(() => {
    socket.on(SocketEvent.FEATURE_REQUESTS_UPDATED, handleFeatureRequestsUpdated);
    return () => {
      socket.off(SocketEvent.FEATURE_REQUESTS_UPDATED, handleFeatureRequestsUpdated);
    };
  }, [handleFeatureRequestsUpdated]);

  const filtered =
    activeFilter === "all" ? requests : requests.filter((r) => r.status === activeFilter);

  return (
    <PageWrapper title="Feature Requests" subtitle="">
      <div className="flex w-full items-center justify-center">
        <div className="w-full space-y-6">
          {/* Submit toggle + form */}
          <div className="flex items-center justify-between">
            <p className="text-sm text-text-secondary">
              Share your ideas and vote on what to build next
            </p>
            <button
              type="button"
              onClick={() => setShowForm((prev) => !prev)}
              className="flex shrink-0 items-center gap-1.5 rounded-lg bg-green-accent px-4 py-2 text-sm font-semibold text-page-bg transition-opacity hover:opacity-90"
            >
              {showForm ? (
                <>
                  <X size={16} />
                  Cancel
                </>
              ) : (
                <>
                  <Plus size={16} />
                  Submit an idea
                </>
              )}
            </button>
          </div>

          <AnimatePresence initial={false}>
            {showForm && (
              <motion.div
                key="submit-form"
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.2, ease: "easeInOut" }}
                className="overflow-hidden"
              >
                <SubmitForm
                  onSuccess={() => {
                    setShowForm(false);
                    queryClient.invalidateQueries({
                      queryKey: ["feature-requests"],
                    });
                  }}
                />
              </motion.div>
            )}
          </AnimatePresence>

          {/* Filter tabs */}
          <div className="flex gap-1 overflow-x-auto rounded-xl bg-surface p-1">
            {FILTER_TABS.map((tab) => (
              <button
                key={tab.value}
                type="button"
                onClick={() => setActiveFilter(tab.value)}
                className={`shrink-0 rounded-lg px-3 py-1.5 text-sm transition-colors ${tabVariants[activeFilter === tab.value ? "active" : "inactive"]}`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Request list */}
          {filtered.length === 0 ? (
            <div className="flex flex-col items-center py-12 text-center">
              <LightbulbDoodle className="h-24 w-20 text-accent-primary/60" />
              <p className="mt-4 text-text-muted">
                {activeFilter === "all"
                  ? "No feature requests yet. Be the first!"
                  : "No requests in this category."}
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              <AnimatePresence initial={false}>
                {filtered.map((request) => (
                  <motion.div
                    key={request.id}
                    layoutId={String(request.id)}
                    layout
                    transition={{ duration: 0.3, ease: "easeInOut" }}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                  >
                    <RequestRow
                      request={request}
                      currentUserId={user?.slack_id ?? ""}
                      onMutate={() =>
                        queryClient.invalidateQueries({
                          queryKey: ["feature-requests"],
                        })
                      }
                    />
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>
          )}
        </div>
      </div>
    </PageWrapper>
  );
}

// ── Submit Form ───────────────────────────────────────────────────────

interface SubmitFormProps {
  onSuccess: () => void;
}

function SubmitForm({ onSuccess }: SubmitFormProps): ReactNode {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [touched, setTouched] = useState<{ title: boolean; description: boolean }>({
    title: false,
    description: false,
  });
  const [submitted, setSubmitted] = useState(false);

  const mutation = useMutation({
    mutationFn: createFeatureRequest,
    onSuccess,
  });

  const titleEmpty = !title.trim();
  const descriptionEmpty = !description.trim();
  const showTitleError = titleEmpty && (touched.title || submitted);
  const showDescriptionError = descriptionEmpty && (touched.description || submitted);

  async function handleSubmit(e: FormEvent): Promise<void> {
    e.preventDefault();
    setSubmitted(true);
    if (titleEmpty || descriptionEmpty) return;
    await mutation.mutateAsync({
      data: { title: title.trim(), description: description.trim() },
    });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3 rounded-xl bg-surface p-4">
      <div>
        <label htmlFor="fr-title" className="mb-1 block text-xs font-medium text-text-secondary">
          Title
          <span className="ml-0.5 text-red-400">*</span>
          <span className="ml-1 text-text-muted">
            ({title.length}/{FEATURE_REQUEST_TITLE_MAX})
          </span>
        </label>
        <input
          id="fr-title"
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={() => setTouched((prev) => ({ ...prev, title: true }))}
          maxLength={FEATURE_REQUEST_TITLE_MAX}
          placeholder="Short, descriptive title"
          required
          className={`w-full rounded-lg border bg-surface-elevated px-3 py-2 text-sm text-text-primary placeholder-text-muted outline-none focus:border-green-accent ${showTitleError ? "border-red-400" : "border-border"}`}
        />
        {showTitleError && <p className="mt-1 text-xs text-red-400">Title is required</p>}
      </div>
      <div>
        <label
          htmlFor="fr-description"
          className="mb-1 block text-xs font-medium text-text-secondary"
        >
          Description
          <span className="ml-0.5 text-red-400">*</span>
        </label>
        {/* biome-ignore lint/a11y/noStaticElementInteractions: wrapper captures blur from composite editor */}
        <div
          onBlur={() => setTouched((prev) => ({ ...prev, description: true }))}
          className={showDescriptionError ? "rounded-lg ring-1 ring-red-400" : ""}
        >
          <MarkdownEditor
            id="fr-description"
            value={description}
            onChange={setDescription}
            maxLength={FEATURE_REQUEST_DESCRIPTION_MAX}
            placeholder="Describe the feature and why it would be useful. Supports **Markdown**."
            rows={6}
            required
          />
        </div>
        {showDescriptionError && (
          <p className="mt-1 text-xs text-red-400">Description is required</p>
        )}
      </div>
      <div className="flex items-center justify-between">
        {mutation.error && (
          <span className="text-xs text-red-400">
            {mutation.error instanceof Error ? mutation.error.message : "Failed to submit"}
          </span>
        )}
        <button
          type="submit"
          disabled={mutation.isPending}
          className="ml-auto rounded-lg bg-green-accent px-4 py-1.5 text-sm font-semibold text-page-bg transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          {mutation.isPending ? "Submitting…" : "Submit"}
        </button>
      </div>
    </form>
  );
}

// ── Request Row (compact list item) ──────────────────────────────────

interface RequestRowProps {
  request: FeatureRequest;
  currentUserId: string;
  onMutate: () => void;
}

function RequestRow({ request, currentUserId, onMutate }: RequestRowProps): ReactNode {
  const navigate = useNavigate();
  const canVote = request.submitted_by !== currentUserId;

  const voteMutation = useMutation({
    mutationFn: toggleFeatureRequestVote,
    onSuccess: onMutate,
  });

  async function handleVote(e: React.MouseEvent): Promise<void> {
    e.stopPropagation();
    await voteMutation.mutateAsync({ data: { request_id: request.id } });
  }

  function handleRowClick(): void {
    navigate({ to: "/feature-requests/$id", params: { id: String(request.id) } });
  }

  const relativeTime = formatRelativeTime(request.created_at);

  return (
    <button
      type="button"
      onClick={handleRowClick}
      className="flex w-full items-center gap-3 rounded-xl bg-surface p-3 text-left transition-colors hover:bg-surface-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-accent"
    >
      {/* Vote */}
      <button
        type="button"
        onClick={handleVote}
        disabled={!canVote || voteMutation.isPending}
        title={canVote ? (request.user_voted ? "Remove vote" : "Upvote") : "Can't vote on own"}
        className={`flex shrink-0 flex-col items-center gap-0.5 rounded-lg px-2 py-1 transition-colors ${
          request.user_voted
            ? "bg-green-accent/20 text-green-accent"
            : canVote
              ? "text-text-muted hover:bg-surface-hover hover:text-text-primary"
              : "cursor-default text-text-muted opacity-40"
        }`}
      >
        {request.user_voted ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
        <span className="text-xs font-semibold tabular-nums">{request.vote_count}</span>
      </button>

      {/* Title + meta */}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <h3 className="truncate text-sm font-medium text-text-primary">{request.title}</h3>
          <span
            className={`shrink-0 rounded-full px-2 py-0.5 text-2xs font-medium ${statusBadgeVariants[request.status]}`}
          >
            {STATUS_LABELS[request.status]}
          </span>
        </div>
        <div className="mt-0.5 flex items-center gap-1.5">
          {request.submitter_avatar ? (
            <img
              src={request.submitter_avatar}
              alt={request.submitter_name}
              className="h-4 w-4 rounded-full"
            />
          ) : (
            <div className="h-4 w-4 rounded-full bg-surface-hover" />
          )}
          <span className="text-2xs text-text-muted">
            {request.submitter_name} · {relativeTime}
          </span>
        </div>
      </div>

      {/* Chevron */}
      <ChevronRight size={16} className="shrink-0 text-text-muted" />
    </button>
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
