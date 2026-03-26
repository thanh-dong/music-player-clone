import type {
  AppSettings,
  BinaryAutoUpdateConfig,
  BinaryStatusResponse,
  BinaryUpdateCheckResponse,
  BinaryUpdateProgress,
  CookieStatusResponse,
  PlaybackScheduleConfig,
  PlaybackWindow,
} from "@music-player/shared";
import { COOKIES_MAX_FILE_SIZE_BYTES, SocketEvent } from "@music-player/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, redirect, useNavigate, useSearch } from "@tanstack/react-router";
import { ArrowLeft, Clock3, Cookie, HardDriveDownload, Settings2 } from "lucide-react";
import { type FormEvent, type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { z } from "zod";
import { AdminNav } from "../../../components/AdminNav.js";
import { BottomSheet } from "../../../components/BottomSheet.js";
import { VinylDoodle } from "../../../components/doodles/index.js";
import { PageWrapper } from "../../../components/PageWrapper.js";
import { RouteErrorFallback } from "../../../components/RouteErrorFallback.js";
import { TimePicker } from "../../../components/TimePicker.js";
import {
  addScheduleWindow,
  cancelBinaryUpdate,
  checkBinaryUpdates,
  deleteCookies,
  deleteScheduleWindow,
  fetchBinaryAutoUpdateConfig,
  fetchBinaryStatus,
  fetchCookieStatus,
  fetchSchedule,
  fetchSettings,
  requireAdmin,
  updateBinary,
  updateBinaryAutoUpdateConfig,
  updateScheduleConfig,
  updateScheduleWindow,
  updateSettings,
  uploadCookies,
} from "../../../lib/admin.js";
import { socket } from "../../../lib/socket.js";

const VALID_SECTIONS = ["general", "schedule", "cookies", "binaries"] as const;

const settingsSectionSchema = z.object({
  section: z.string().optional(),
});

export const Route = createFileRoute("/_app/admin/settings")({
  errorComponent: RouteErrorFallback,
  validateSearch: settingsSectionSchema,
  beforeLoad: async ({ context }) => {
    if (!context.user?.is_admin) {
      throw redirect({ to: "/" });
    }
    const result = await requireAdmin();
    if (!result) {
      throw redirect({ to: "/" });
    }
  },
  loaderDeps: ({ search }) => ({ section: search.section }),
  loader: ({ deps }) => {
    if (
      deps.section !== undefined &&
      !(VALID_SECTIONS as readonly string[]).includes(deps.section)
    ) {
      throw redirect({ to: "/not-found" });
    }
  },
  component: SettingsPage,
});

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

function Spinner(): ReactNode {
  return <VinylDoodle className="h-3.5 w-3.5 text-accent-primary" />;
}

type SettingsSectionId = "overview" | "general" | "schedule" | "cookies" | "binaries";

interface SettingsOverviewCardProps {
  actionLabel: string;
  description: string;
  icon: ReactNode;
  summary: ReactNode;
  title: string;
  onOpen: () => void;
}

function formatDailySongLimit(limit: number | undefined): string {
  if (limit === undefined) return "Loading...";
  return limit === 0 ? "Unlimited songs per day" : `${limit} songs per day`;
}

function formatShortDate(value: string | null | undefined): string {
  if (!value) return "-";
  return new Date(value).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function isCookieExpirySoon(expiresAt: string | null | undefined): boolean {
  if (!expiresAt) return false;
  const expiresMs = new Date(expiresAt).getTime();
  if (Number.isNaN(expiresMs)) return false;
  const diff = expiresMs - Date.now();
  return diff > 0 && diff <= 7 * 24 * 60 * 60 * 1000;
}

function OverviewPill({
  children,
  tone = "default",
}: {
  children: ReactNode;
  tone?: "default" | "warning";
}): ReactNode {
  return (
    <span
      className={`rounded-full border px-3 py-1 text-xs font-semibold ${
        tone === "warning"
          ? "border-amber-accent/30 bg-amber-accent/10 text-amber-accent"
          : "border-border bg-page-bg text-text-secondary transition-colors group-hover:bg-surface-elevated"
      }`}
    >
      {children}
    </span>
  );
}

function getScheduleSummaryPills(schedule: PlaybackScheduleConfig | undefined): ReactNode {
  if (schedule === undefined) return <OverviewPill>Loading...</OverviewPill>;
  if (!schedule.enabled) return <OverviewPill>Off</OverviewPill>;

  return (
    <>
      <OverviewPill>On</OverviewPill>
      <OverviewPill>
        {schedule.windows.length} {schedule.windows.length === 1 ? "window" : "windows"}
      </OverviewPill>
      <OverviewPill>{schedule.finish_current_song ? "Finish song" : "Hard stop"}</OverviewPill>
    </>
  );
}

function getCookieSummaryPills(cookieStatus: CookieStatusResponse | undefined): ReactNode {
  if (cookieStatus === undefined) return <OverviewPill>Loading...</OverviewPill>;
  if (cookieStatus.status === "none") return <OverviewPill>No cookies</OverviewPill>;

  return (
    <>
      <OverviewPill tone={cookieStatus.status === "expired" ? "warning" : "default"}>
        {cookieStatus.status === "active" ? "Active" : "Expired"}
      </OverviewPill>
      {cookieStatus.expiresAt && (
        <OverviewPill tone={isCookieExpirySoon(cookieStatus.expiresAt) ? "warning" : "default"}>
          Expires {formatShortDate(cookieStatus.expiresAt)}
        </OverviewPill>
      )}
    </>
  );
}

function getBinarySummaryPills(status: BinaryStatusResponse | undefined): ReactNode {
  if (status === undefined) return <OverviewPill>Loading...</OverviewPill>;

  return (
    <>
      <OverviewPill>{status.ytDlp.version ? `yt-dlp` : `yt-dlp missing`}</OverviewPill>
      <OverviewPill>{status.ffmpeg.version ? `ffmpeg` : `ffmpeg missing`}</OverviewPill>
    </>
  );
}

function SettingsOverviewCard({
  actionLabel,
  description,
  icon,
  summary,
  title,
  onOpen,
}: SettingsOverviewCardProps): ReactNode {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="group flex w-full cursor-pointer flex-col gap-4 rounded-2xl border border-border bg-surface-elevated p-5 text-left transition-colors hover:bg-surface"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-surface text-accent-primary">
            {icon}
          </div>
          <div className="min-w-0">
            <p className="text-base font-semibold text-text-primary">{title}</p>
            <p className="mt-1 text-sm text-text-secondary">{description}</p>
          </div>
        </div>
        <span className="rounded-full bg-surface px-3 py-1 text-xs font-semibold text-text-secondary transition-colors group-hover:bg-surface-elevated">
          {actionLabel}
        </span>
      </div>
      <div className="flex flex-wrap gap-2">{summary}</div>
    </button>
  );
}

interface FocusedSettingsPanelProps {
  children: ReactNode;
  description: string;
  eyebrow?: string;
  title: string;
  onBack: () => void;
}

function FocusedSettingsPanel({
  children,
  description,
  eyebrow = "Settings editor",
  title,
  onBack,
}: FocusedSettingsPanelProps): ReactNode {
  return (
    <section className="rounded-2xl bg-surface p-5 md:p-6">
      <div className="mb-5 flex flex-col gap-4 border-b border-border pb-5 md:flex-row md:items-start md:justify-between">
        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to settings overview"
            className="flex w-fit cursor-pointer items-center gap-2 rounded-lg border border-border bg-surface-elevated px-3 py-2 text-sm font-medium text-text-secondary transition-colors hover:bg-surface-hover hover:text-text-primary"
          >
            <ArrowLeft size={15} />
            Back
          </button>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-text-muted">
              {eyebrow}
            </p>
            <h2 className="mt-2 font-jakarta text-2xl font-bold text-text-primary">{title}</h2>
            <p className="mt-1 max-w-2xl text-sm text-text-secondary">{description}</p>
          </div>
        </div>
      </div>
      {children}
    </section>
  );
}

export function SettingsPage(): ReactNode {
  const queryClient = useQueryClient();
  const navigate = useNavigate({ from: "/admin/settings" });
  const search = useSearch({ from: "/_app/admin/settings" });
  const activeSection = (search.section ?? "overview") as SettingsSectionId;

  const { data: settings } = useQuery<AppSettings>({
    queryKey: ["admin", "settings"],
    queryFn: () => fetchSettings(),
  });

  const { data: schedule } = useQuery<PlaybackScheduleConfig>({
    queryKey: ["admin", "schedule"],
    queryFn: () => fetchSchedule(),
  });

  const { data: cookieStatus } = useQuery<CookieStatusResponse>({
    queryKey: ["admin", "cookies", "status"],
    queryFn: () => fetchCookieStatus(),
  });

  const { data: binaryStatus } = useQuery<BinaryStatusResponse>({
    queryKey: ["admin", "binaries", "status"],
    queryFn: () => fetchBinaryStatus(),
  });

  function openSection(section: Exclude<SettingsSectionId, "overview">): void {
    navigate({ to: "/admin/settings", search: { section } });
  }

  function goToOverview(): void {
    navigate({ to: "/admin/settings", search: {} });
  }

  return (
    <PageWrapper title="App Settings" subtitle="Configure application behavior">
      <AdminNav />
      {activeSection === "overview" ? (
        <section className="flex flex-col gap-5 rounded-2xl bg-surface p-5 md:p-6">
          <div className="grid gap-4 lg:grid-cols-2">
            <SettingsOverviewCard
              title="General"
              description="Tune the queue rules that affect daily submissions, flagging, and max song length."
              summary={
                <>
                  <OverviewPill>{formatDailySongLimit(settings?.daily_song_limit)}</OverviewPill>
                  <OverviewPill>Flag at {settings?.flag_threshold ?? "..."}</OverviewPill>
                  <OverviewPill>
                    {(settings?.max_song_duration ?? 0) === 0
                      ? "Unlimited length"
                      : `${Math.round((settings?.max_song_duration ?? 0) / 60)} min max`}
                  </OverviewPill>
                </>
              }
              actionLabel="Edit"
              icon={<Settings2 size={18} />}
              onOpen={() => openSection("general")}
            />
            <SettingsOverviewCard
              title="Playback Schedule"
              description="Control when autoplay is allowed and whether the current song can finish after a window ends."
              summary={getScheduleSummaryPills(schedule)}
              actionLabel="Manage"
              icon={<Clock3 size={18} />}
              onOpen={() => openSection("schedule")}
            />
            <SettingsOverviewCard
              title="YouTube Cookies"
              description="Upload or replace cookies so restricted videos keep working when YouTube requires authentication."
              summary={getCookieSummaryPills(cookieStatus)}
              actionLabel="Open"
              icon={<Cookie size={18} />}
              onOpen={() => openSection("cookies")}
            />
            <SettingsOverviewCard
              title="System Binaries"
              description="Check installation status and update yt-dlp or FFmpeg from one dedicated maintenance view."
              summary={getBinarySummaryPills(binaryStatus)}
              actionLabel="Inspect"
              icon={<HardDriveDownload size={18} />}
              onOpen={() => openSection("binaries")}
            />
          </div>
        </section>
      ) : activeSection === "general" ? (
        <FocusedSettingsPanel
          title="General"
          description="Edit the core queue rules in one place, then save them together when everything looks right."
          onBack={goToOverview}
        >
          <GeneralSettingsSection
            settings={settings}
            onSaved={(updated) => {
              queryClient.setQueryData(["admin", "settings"], updated);
            }}
          />
        </FocusedSettingsPanel>
      ) : activeSection === "schedule" ? (
        <FocusedSettingsPanel
          title="Playback Schedule"
          description="Restrict autoplay to specific windows and refine how playback behaves when a window ends."
          onBack={goToOverview}
        >
          <PlaybackScheduleSection />
        </FocusedSettingsPanel>
      ) : activeSection === "cookies" ? (
        <FocusedSettingsPanel
          title="YouTube Cookies"
          description="Manage the cookie file used for restricted videos without the clutter of the other admin tools."
          onBack={goToOverview}
        >
          <CookiesSection />
        </FocusedSettingsPanel>
      ) : (
        <FocusedSettingsPanel
          title="System Binaries"
          description="Check versions, inspect update availability, and run maintenance actions in a dedicated space."
          onBack={goToOverview}
        >
          <BinariesSection />
        </FocusedSettingsPanel>
      )}
    </PageWrapper>
  );
}

interface GeneralSettingsSectionProps {
  settings: AppSettings | undefined;
  onSaved: (updated: AppSettings) => void;
}

function GeneralSettingsSection({ settings, onSaved }: GeneralSettingsSectionProps): ReactNode {
  const [draft, setDraft] = useState({
    daily_song_limit: "0",
    flag_threshold: "1",
    max_song_duration: "0",
  });
  const [message, setMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!settings) return;
    setDraft({
      daily_song_limit: String(settings.daily_song_limit),
      flag_threshold: String(settings.flag_threshold),
      max_song_duration: String(Math.round((settings.max_song_duration ?? 0) / 60)),
    });
  }, [settings]);

  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => setMessage(null), 2500);
    return () => window.clearTimeout(timer);
  }, [message]);

  const saveMutation = useMutation({
    mutationFn: (data: {
      daily_song_limit: number;
      flag_threshold: number;
      max_song_duration: number;
    }) => updateSettings({ data }),
    onSuccess: (updated) => {
      onSaved(updated);
      setMessage("Settings saved");
      setErrorMessage(null);
    },
    onError: (error) => {
      setMessage(null);
      setErrorMessage(error instanceof Error ? error.message : "Failed to update settings");
    },
  });

  const parsedDailyLimit = Number.parseInt(draft.daily_song_limit, 10);
  const parsedFlagThreshold = Number.parseInt(draft.flag_threshold, 10);
  const parsedMaxDurationMinutes = Number.parseInt(draft.max_song_duration, 10);

  const validationMessage =
    Number.isNaN(parsedDailyLimit) || parsedDailyLimit < 0 || parsedDailyLimit > 100
      ? "Daily song limit must be between 0 and 100"
      : Number.isNaN(parsedFlagThreshold) || parsedFlagThreshold < 1 || parsedFlagThreshold > 50
        ? "Flag threshold must be between 1 and 50"
        : Number.isNaN(parsedMaxDurationMinutes) ||
            parsedMaxDurationMinutes < 0 ||
            parsedMaxDurationMinutes > 360
          ? "Max song duration must be between 0 and 360 minutes"
          : null;

  const hasChanges =
    settings !== undefined &&
    (parsedDailyLimit !== settings.daily_song_limit ||
      parsedFlagThreshold !== settings.flag_threshold ||
      parsedMaxDurationMinutes * 60 !== (settings.max_song_duration ?? 0));

  function handleCancel(): void {
    if (!settings) return;
    setDraft({
      daily_song_limit: String(settings.daily_song_limit),
      flag_threshold: String(settings.flag_threshold),
      max_song_duration: String(Math.round((settings.max_song_duration ?? 0) / 60)),
    });
    setErrorMessage(null);
    setMessage(null);
  }

  function handleChange(field: keyof typeof draft, value: string): void {
    setDraft((current) => ({ ...current, [field]: value }));
    setErrorMessage(null);
  }

  async function handleSubmit(e: FormEvent): Promise<void> {
    e.preventDefault();
    if (!settings || validationMessage) {
      setErrorMessage(validationMessage);
      return;
    }

    await saveMutation.mutateAsync({
      daily_song_limit: parsedDailyLimit,
      flag_threshold: parsedFlagThreshold,
      max_song_duration: parsedMaxDurationMinutes * 60,
    });
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-3 md:grid-cols-3">
        <div className="rounded-xl border border-border bg-surface-elevated p-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-text-muted">
            Daily limit preview
          </p>
          <p className="mt-2 text-lg font-semibold text-text-primary">
            {Number.isNaN(parsedDailyLimit)
              ? "-"
              : parsedDailyLimit === 0
                ? "Unlimited"
                : `${parsedDailyLimit} songs`}
          </p>
          <p className="mt-1 text-xs text-text-secondary">
            Normal users can add this many songs per day.
          </p>
        </div>
        <div className="rounded-xl border border-border bg-surface-elevated p-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-text-muted">
            Flag threshold preview
          </p>
          <p className="mt-2 text-lg font-semibold text-text-primary">
            {Number.isNaN(parsedFlagThreshold) ? "-" : `${parsedFlagThreshold} flags`}
          </p>
          <p className="mt-1 text-xs text-text-secondary">
            Songs suspend automatically when they hit this count.
          </p>
        </div>
        <div className="rounded-xl border border-border bg-surface-elevated p-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-text-muted">
            Duration preview
          </p>
          <p className="mt-2 text-lg font-semibold text-text-primary">
            {Number.isNaN(parsedMaxDurationMinutes)
              ? "-"
              : parsedMaxDurationMinutes === 0
                ? "Unlimited"
                : `${parsedMaxDurationMinutes} min`}
          </p>
          <p className="mt-1 text-xs text-text-secondary">
            Anything longer than this is rejected on add.
          </p>
        </div>
      </div>

      <form
        onSubmit={handleSubmit}
        className="flex flex-col gap-4 rounded-2xl border border-border bg-surface-elevated p-4 md:p-5"
      >
        <div className="grid gap-4 md:grid-cols-3">
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-semibold text-text-primary">Daily Song Limit</span>
            <span className="text-xs text-text-muted">Use 0 for unlimited submissions.</span>
            <input
              type="number"
              min={0}
              max={100}
              value={draft.daily_song_limit}
              onChange={(e) => handleChange("daily_song_limit", e.target.value)}
              className="rounded-xl border border-border bg-surface px-3 py-2.5 text-sm text-text-primary outline-none transition-colors focus:border-green-accent [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-semibold text-text-primary">Flag Threshold</span>
            <span className="text-xs text-text-muted">
              Set the vote count that suspends a song.
            </span>
            <input
              type="number"
              min={1}
              max={50}
              value={draft.flag_threshold}
              onChange={(e) => handleChange("flag_threshold", e.target.value)}
              className="rounded-xl border border-border bg-surface px-3 py-2.5 text-sm text-text-primary outline-none transition-colors focus:border-green-accent [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-semibold text-text-primary">Max Song Duration</span>
            <span className="text-xs text-text-muted">Use 0 to remove the duration limit.</span>
            <input
              type="number"
              min={0}
              max={360}
              value={draft.max_song_duration}
              onChange={(e) => handleChange("max_song_duration", e.target.value)}
              className="rounded-xl border border-border bg-surface px-3 py-2.5 text-sm text-text-primary outline-none transition-colors focus:border-green-accent [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
            />
          </label>
        </div>

        {(validationMessage || errorMessage) && (
          <p className="text-xs text-red-accent">{validationMessage ?? errorMessage}</p>
        )}
        {message && <p className="text-xs text-green-accent">{message}</p>}

        <div className="flex items-center gap-2">
          <button
            type="submit"
            disabled={
              !hasChanges || Boolean(validationMessage) || saveMutation.isPending || !settings
            }
            className="flex cursor-pointer items-center gap-1.5 rounded-lg bg-green-accent px-4 py-2 text-sm font-semibold text-black transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {saveMutation.isPending ? <Spinner /> : "Save"}
          </button>
          <button
            type="button"
            onClick={handleCancel}
            disabled={saveMutation.isPending || !hasChanges}
            className="cursor-pointer rounded-lg border border-border bg-surface px-4 py-2 text-sm font-medium text-text-secondary transition-colors hover:bg-surface-hover hover:text-text-primary disabled:cursor-not-allowed disabled:opacity-40"
          >
            Cancel
          </button>
        </div>
      </form>
    </div>
  );
}

// --- Playback Schedule Section ---

function PlaybackScheduleSection(): ReactNode {
  const queryClient = useQueryClient();

  const { data: schedule } = useQuery<PlaybackScheduleConfig>({
    queryKey: ["admin", "schedule"],
    queryFn: () => fetchSchedule(),
  });

  const configMutation = useMutation({
    mutationFn: (data: Partial<Pick<PlaybackScheduleConfig, "enabled" | "finish_current_song">>) =>
      updateScheduleConfig({ data }),
    onSuccess: (updated) => queryClient.setQueryData(["admin", "schedule"], updated),
  });

  const addMutation = useMutation({
    mutationFn: (data: { start_time: string; end_time: string }) => addScheduleWindow({ data }),
    onSuccess: (updated) => {
      queryClient.setQueryData(["admin", "schedule"], updated);
      setNewStart("");
      setNewEnd("");
      setAddError(null);
    },
    onError: (err: Error) => setAddError(err.message),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => deleteScheduleWindow({ data: { id } }),
    onSuccess: (updated) => queryClient.setQueryData(["admin", "schedule"], updated),
  });

  const editMutation = useMutation({
    mutationFn: (data: { id: number; start_time: string; end_time: string }) =>
      updateScheduleWindow({ data }),
    onSuccess: (updated) => {
      queryClient.setQueryData(["admin", "schedule"], updated);
      setEditingId(null);
      setEditError(null);
    },
    onError: (err: Error) => setEditError(err.message),
  });

  const [showAddForm, setShowAddForm] = useState(false);
  const [newStart, setNewStart] = useState("09:00");
  const [newEnd, setNewEnd] = useState("18:00");
  const [addError, setAddError] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<number | null>(null);
  const [editStart, setEditStart] = useState("");
  const [editEnd, setEditEnd] = useState("");
  const [editError, setEditError] = useState<string | null>(null);

  function handleAdd(e: FormEvent): void {
    e.preventDefault();
    setAddError(null);
    addMutation.mutate(
      { start_time: newStart, end_time: newEnd },
      {
        onSuccess: () => {
          setShowAddForm(false);
          setNewStart("09:00");
          setNewEnd("18:00");
        },
      },
    );
  }

  function startEdit(w: PlaybackWindow): void {
    setEditingId(w.id);
    setEditStart(w.start_time);
    setEditEnd(w.end_time);
    setEditError(null);
  }

  function handleEditSave(id: number): void {
    editMutation.mutate({ id, start_time: editStart, end_time: editEnd });
  }

  const enabled = schedule?.enabled ?? false;
  const windows = schedule?.windows ?? [];

  function renderTimeline(): ReactNode {
    return (
      <div className="relative h-5 w-full rounded bg-surface-elevated overflow-hidden">
        {windows.map((w) => {
          const startPct = (toMinutes(w.start_time) / (24 * 60)) * 100;
          const widthPct = ((toMinutes(w.end_time) - toMinutes(w.start_time)) / (24 * 60)) * 100;
          return (
            <div
              key={w.id}
              className="absolute top-0 h-full bg-green-accent/60 rounded"
              style={{ left: `${startPct}%`, width: `${widthPct}%` }}
            />
          );
        })}
        {(() => {
          const now = new Date();
          const nowMinutes = now.getHours() * 60 + now.getMinutes();
          const pct = (nowMinutes / (24 * 60)) * 100;
          return (
            <div
              className="absolute top-0 h-full w-px bg-text-primary opacity-60"
              style={{ left: `${pct}%` }}
            />
          );
        })()}
      </div>
    );
  }

  return (
    <div className="rounded-xl bg-surface p-4 flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <div className="flex flex-col gap-1">
          <span className="text-sm font-semibold text-text-primary">Playback Schedule</span>
          <span className="text-xs text-text-muted">
            Restrict auto-play to specific daily time windows.
          </span>
        </div>
        <button
          type="button"
          onClick={() => configMutation.mutate({ enabled: !enabled })}
          disabled={configMutation.isPending}
          className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${
            enabled ? "bg-green-accent" : "bg-border"
          } disabled:opacity-40`}
          aria-label={enabled ? "Disable schedule" : "Enable schedule"}
        >
          <span
            className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform ${
              enabled ? "translate-x-4" : "translate-x-0.5"
            }`}
          />
        </button>
      </div>

      {enabled && (
        <>
          <div className="text-xs text-text-muted">
            Timezone: <span className="text-text-primary font-mono">{schedule?.timezone}</span>
          </div>

          <div className="flex items-center justify-between">
            <div className="flex flex-col gap-0.5">
              <span className="text-xs font-medium text-text-primary">Finish current song</span>
              <span className="text-xs text-text-muted">
                When a window ends, let the playing song finish before stopping.
              </span>
            </div>
            <button
              type="button"
              onClick={() =>
                configMutation.mutate({ finish_current_song: !schedule?.finish_current_song })
              }
              disabled={configMutation.isPending}
              className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${
                schedule?.finish_current_song ? "bg-green-accent" : "bg-border"
              } disabled:opacity-40`}
              aria-label="Toggle finish current song"
            >
              <span
                className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform ${
                  schedule?.finish_current_song ? "translate-x-4" : "translate-x-0.5"
                }`}
              />
            </button>
          </div>

          {windows.length > 0 && (
            <div className="flex flex-col gap-1">
              <span className="text-xs text-text-muted">Timeline</span>
              {renderTimeline()}
              <div className="flex justify-between text-[10px] text-text-muted">
                <span>00:00</span>
                <span>12:00</span>
                <span>24:00</span>
              </div>
            </div>
          )}

          {windows.length > 0 ? (
            <div className="flex flex-col gap-2">
              {[...windows]
                .sort((a, b) => a.start_time.localeCompare(b.start_time))
                .map((w) =>
                  editingId === w.id ? (
                    <div
                      key={w.id}
                      className="flex flex-col gap-2 rounded-lg bg-surface-elevated p-2"
                    >
                      <div className="flex items-center gap-2">
                        <TimePicker value={editStart} onChange={setEditStart} label="Start time" />
                        <span className="text-xs text-text-muted">–</span>
                        <TimePicker value={editEnd} onChange={setEditEnd} label="End time" />
                        <button
                          type="button"
                          onClick={() => handleEditSave(w.id)}
                          disabled={editMutation.isPending}
                          className="rounded bg-green-accent px-2 py-1 text-xs font-semibold text-black disabled:opacity-40"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="rounded px-2 py-1 text-xs text-text-muted hover:text-text-primary"
                        >
                          Cancel
                        </button>
                      </div>
                      {editError && <span className="text-xs text-red-accent">{editError}</span>}
                    </div>
                  ) : (
                    <div
                      key={w.id}
                      className="flex items-center justify-between rounded-lg bg-surface-elevated px-3 py-2"
                    >
                      <span className="text-sm font-mono text-text-primary">
                        {w.start_time} – {w.end_time}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => startEdit(w)}
                          className="text-xs text-text-muted hover:text-text-primary"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteMutation.mutate(w.id)}
                          disabled={deleteMutation.isPending}
                          className="text-xs text-red-accent hover:opacity-80 disabled:opacity-40"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  ),
                )}
            </div>
          ) : (
            <p className="text-xs text-text-muted">No windows configured. Music will not play.</p>
          )}

          <button
            type="button"
            onClick={() => setShowAddForm(true)}
            className="flex items-center gap-1.5 self-start rounded-lg border border-dashed border-border px-3 py-1.5 text-xs text-text-muted hover:border-green-accent/50 hover:text-text-primary transition-colors"
          >
            <span className="text-base leading-none">+</span> Add window
          </button>

          <BottomSheet
            open={showAddForm}
            onClose={() => {
              setShowAddForm(false);
              setAddError(null);
            }}
            title="Add playback window"
          >
            <form onSubmit={handleAdd} className="flex flex-col gap-6">
              <div className="flex items-center justify-center gap-6">
                <div className="flex flex-col items-center gap-2">
                  <span className="text-xs font-medium text-text-muted">Start</span>
                  <TimePicker value={newStart} onChange={setNewStart} label="Start time" />
                </div>
                <span className="text-lg font-bold text-text-muted">–</span>
                <div className="flex flex-col items-center gap-2">
                  <span className="text-xs font-medium text-text-muted">End</span>
                  <TimePicker value={newEnd} onChange={setNewEnd} label="End time" />
                </div>
              </div>
              {addError && <span className="text-center text-xs text-red-accent">{addError}</span>}
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setShowAddForm(false);
                    setAddError(null);
                  }}
                  className="flex-1 rounded-lg border border-border py-2.5 text-sm text-text-muted hover:text-text-primary transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={addMutation.isPending}
                  className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-green-accent py-2.5 text-sm font-semibold text-black disabled:opacity-40"
                >
                  {addMutation.isPending ? <Spinner /> : "Add window"}
                </button>
              </div>
            </form>
          </BottomSheet>
        </>
      )}
    </div>
  );
}

// --- Cookies Section ---

const cookieStatusStyles: Record<string, { badgeClass: string; label: string }> = {
  none: {
    label: "No cookies",
    badgeClass: "border-border bg-surface-elevated text-text-muted",
  },
  active: {
    label: "Active",
    badgeClass: "border-green-accent/30 bg-green-accent/10 text-green-accent",
  },
  expired: {
    label: "Expired",
    badgeClass: "border-amber-accent/30 bg-amber-accent/10 text-amber-accent",
  },
};

function CookiesSection(): ReactNode {
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const { data: cookieStatus } = useQuery<CookieStatusResponse>({
    queryKey: ["admin", "cookies", "status"],
    queryFn: () => fetchCookieStatus(),
  });

  const [uploadError, setUploadError] = useState<string | null>(null);
  const [showGuide, setShowGuide] = useState(false);

  // Listen for cookies:expired socket event to auto-refresh
  useEffect(() => {
    function handleExpired(): void {
      queryClient.invalidateQueries({ queryKey: ["admin", "cookies", "status"] });
    }
    socket.on(SocketEvent.COOKIES_EXPIRED, handleExpired);
    return () => {
      socket.off(SocketEvent.COOKIES_EXPIRED, handleExpired);
    };
  }, [queryClient]);

  const uploadMutation = useMutation({
    mutationFn: (content_base64: string) => uploadCookies({ data: { content_base64 } }),
    onSuccess: (data) => {
      queryClient.setQueryData(["admin", "cookies", "status"], data);
      setUploadError(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
    },
    onError: (err: Error) => {
      setUploadError(err.message);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: () => deleteCookies(),
    onSuccess: () => {
      queryClient.setQueryData(["admin", "cookies", "status"], {
        status: "none",
        uploadedAt: null,
        lastValidatedAt: null,
        expiresAt: null,
      } satisfies CookieStatusResponse);
      setUploadError(null);
    },
  });

  function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>): void {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadError(null);

    if (file.size > COOKIES_MAX_FILE_SIZE_BYTES) {
      setUploadError("File exceeds maximum size (100KB)");
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      // data:...;base64,<content> — extract the base64 part
      const base64 = result.includes(",") ? result.split(",")[1] : result;
      uploadMutation.mutate(base64);
    };
    reader.onerror = () => {
      setUploadError("Failed to read file");
    };
    reader.readAsDataURL(file);
  }

  const status = cookieStatus?.status ?? "none";
  const style = cookieStatusStyles[status] ?? cookieStatusStyles.none;
  const expirySoon = isCookieExpirySoon(cookieStatus?.expiresAt);

  return (
    <div className="rounded-xl bg-surface p-4 flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <span className="text-sm font-semibold text-text-primary">YouTube Cookies</span>
          <span className="text-xs text-text-muted">
            Keep restricted YouTube playback working with a valid authenticated cookie file.
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span
            className={`rounded-full border px-3 py-1 text-xs font-semibold ${style.badgeClass}`}
          >
            {style.label}
          </span>
          {expirySoon && (
            <span className="rounded-full border border-amber-accent/30 bg-amber-accent/10 px-3 py-1 text-xs font-semibold text-amber-accent">
              Expires soon
            </span>
          )}
        </div>
      </div>

      <div className="grid gap-3 rounded-xl border border-border bg-surface-elevated p-4 sm:grid-cols-3">
        <div className="flex flex-col gap-1">
          <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-text-muted">
            Uploaded
          </span>
          <span className="text-sm font-medium text-text-primary">
            {formatShortDate(cookieStatus?.uploadedAt)}
          </span>
        </div>
        <div className="flex flex-col gap-1">
          <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-text-muted">
            Last validated
          </span>
          <span className="text-sm font-medium text-text-primary">
            {formatShortDate(cookieStatus?.lastValidatedAt)}
          </span>
        </div>
        <div className="flex flex-col gap-1">
          <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-text-muted">
            Expires
          </span>
          <span
            className={`text-sm font-medium ${expirySoon ? "text-amber-accent" : "text-text-primary"}`}
          >
            {formatShortDate(cookieStatus?.expiresAt)}
          </span>
        </div>
      </div>

      {/* Upload */}
      <div className="flex items-center gap-3">
        <label className="rounded-lg bg-green-accent px-4 py-2 text-xs font-semibold text-black transition-opacity hover:opacity-90 cursor-pointer flex items-center gap-1.5">
          {uploadMutation.isPending ? <Spinner /> : "Upload Cookie File"}
          <input
            ref={fileInputRef}
            type="file"
            accept=".txt"
            onChange={handleFileSelect}
            disabled={uploadMutation.isPending}
            className="hidden"
          />
        </label>

        {/* Delete button — only when cookies exist */}
        {status !== "none" && (
          <button
            type="button"
            onClick={() => deleteMutation.mutate()}
            disabled={deleteMutation.isPending}
            className="rounded-lg bg-red-accent/20 px-4 py-2 text-xs font-semibold text-red-accent border border-red-accent/30 transition-opacity hover:opacity-90 disabled:opacity-40 flex items-center gap-1.5"
          >
            {deleteMutation.isPending ? <Spinner /> : "Remove Cookies"}
          </button>
        )}
      </div>

      {/* Error */}
      {uploadError && <p className="text-xs text-red-accent">{uploadError}</p>}

      {/* Success */}
      {uploadMutation.isSuccess && (
        <p className="text-xs text-green-accent">Cookies uploaded and validated successfully</p>
      )}

      {/* Guide toggle */}
      <button
        type="button"
        onClick={() => setShowGuide((v) => !v)}
        className="self-start text-xs text-blue-accent hover:text-blue-accent transition-colors"
      >
        {showGuide ? "Hide guide" : "How to get cookies?"}
      </button>

      {/* Collapsible guide */}
      {showGuide && (
        <div className="rounded-lg bg-surface-elevated p-3 flex flex-col gap-2 text-xs text-text-secondary border border-border">
          <p className="font-semibold text-text-primary">How to export YouTube cookies</p>
          <ol className="list-decimal list-inside flex flex-col gap-1.5">
            <li>
              Open Chrome (or Brave, CocCoc, Edge, etc.) and install{" "}
              <a
                href="https://chromewebstore.google.com/detail/get-cookiestxt-locally/cclelndahbckbenkjhflpdbgdldlbecc"
                target="_blank"
                rel="noopener noreferrer"
                className="text-blue-accent underline hover:text-blue-accent"
              >
                Get cookies.txt LOCALLY
              </a>
            </li>
            <li>
              Go to browser Settings &gt; Extensions and turn on{" "}
              <span className="text-text-primary font-medium">Allow in Incognito</span> for this
              extension
            </li>
            <li>
              Open an Incognito window and go to{" "}
              <span className="text-text-primary font-medium">youtube.com</span>
            </li>
            <li>Log in to your YouTube / Google account</li>
            <li>
              Click the extension icon and export cookies as a{" "}
              <span className="text-text-primary font-medium">.txt file</span>
            </li>
            <li>Upload that file here using the button above</li>
          </ol>
          <p className="text-text-muted mt-1">
            Use Incognito so your main session stays untouched. Cookies expire over time — re-upload
            when needed.
          </p>
        </div>
      )}
    </div>
  );
}

// --- Binaries Section ---

type UpdateState =
  | "idle"
  | "stopping"
  | "downloading"
  | "extracting"
  | "verifying"
  | "done"
  | "error";

const updateStateLabels: Record<UpdateState, string> = {
  idle: "",
  stopping: "Stopping playback...",
  downloading: "Downloading update...",
  extracting: "Extracting...",
  verifying: "Verifying...",
  done: "Updated successfully",
  error: "Update failed",
};

function BinariesSection(): ReactNode {
  const { data: status, isLoading: statusLoading } = useQuery<BinaryStatusResponse>({
    queryKey: ["admin", "binaries", "status"],
    queryFn: () => fetchBinaryStatus(),
  });

  const [updateCheck, setUpdateCheck] = useState<BinaryUpdateCheckResponse | null>(null);
  const [ytDlpState, setYtDlpState] = useState<UpdateState>("idle");
  const [ffmpegState, setFfmpegState] = useState<UpdateState>("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [progressDetail, setProgressDetail] = useState<string | null>(null);
  const [updating, setUpdating] = useState(false);
  const [confirmBinary, setConfirmBinary] = useState<"yt-dlp" | "ffmpeg" | null>(null);
  const [confirmInput, setConfirmInput] = useState("");

  const queryClient = useQueryClient();

  const { data: autoUpdateConfig } = useQuery<BinaryAutoUpdateConfig>({
    queryKey: ["admin", "binaries", "auto-update"],
    queryFn: () => fetchBinaryAutoUpdateConfig(),
  });

  const autoUpdateMutation = useMutation({
    mutationFn: (data: { enabled?: boolean; time?: string }) =>
      updateBinaryAutoUpdateConfig({ data }),
    onSuccess: (updated) => queryClient.setQueryData(["admin", "binaries", "auto-update"], updated),
  });

  const [showTimePicker, setShowTimePicker] = useState(false);
  const [pendingTime, setPendingTime] = useState("03:00");

  // Listen for socket progress events
  const handleProgress = useCallback(
    (payload: BinaryUpdateProgress) => {
      const setState = payload.binary === "yt-dlp" ? setYtDlpState : setFfmpegState;
      setState(payload.step);
      setProgressDetail(payload.detail ?? null);

      if (payload.step === "error") {
        setErrorMessage(payload.error ?? "Update failed");
        setProgressDetail(null);
        setUpdating(false);
      }

      if (payload.step === "done") {
        setUpdating(false);
        setProgressDetail(null);
        setUpdateCheck(null);
        queryClient.invalidateQueries({ queryKey: ["admin", "binaries", "status"] });
      }
    },
    [queryClient],
  );

  useEffect(() => {
    socket.on(SocketEvent.BINARY_UPDATE_PROGRESS, handleProgress);
    return () => {
      socket.off(SocketEvent.BINARY_UPDATE_PROGRESS, handleProgress);
    };
  }, [handleProgress]);

  const checkMutation = useMutation({
    mutationFn: () => checkBinaryUpdates(),
    onSuccess: (data) => {
      setUpdateCheck(data);
    },
  });

  function handleUpdateClick(binary: "yt-dlp" | "ffmpeg"): void {
    setConfirmBinary(binary);
    setConfirmInput("");
  }

  function handleConfirmUpdate(): void {
    if (!confirmBinary || confirmInput !== "update") return;
    setConfirmBinary(null);
    setConfirmInput("");
    setUpdating(true);
    setErrorMessage(null);
    const setState = confirmBinary === "yt-dlp" ? setYtDlpState : setFfmpegState;
    setState("stopping");
    const binary = confirmBinary;
    // Fire and forget — progress comes via socket
    updateBinary({ data: { binary } }).catch((err: Error) => {
      setState("error");
      setErrorMessage(err.message);
      setUpdating(false);
    });
  }

  return (
    <div className="rounded-xl bg-surface p-4 flex flex-col gap-4">
      <span className="text-sm font-semibold text-text-primary">System Binaries</span>

      {/* Binary cards */}
      <div className="flex flex-col gap-3">
        <BinaryCard
          label="yt-dlp"
          version={status?.ytDlp.version ?? null}
          loading={statusLoading}
          update={updateCheck?.ytDlp ?? null}
          updateState={ytDlpState}
          progressDetail={ytDlpState === "downloading" ? progressDetail : null}
          onUpdate={() => handleUpdateClick("yt-dlp")}
          disabled={updating || checkMutation.isPending}
        />
        <BinaryCard
          label="FFmpeg"
          version={status?.ffmpeg.version ?? null}
          loading={statusLoading}
          update={updateCheck?.ffmpeg ?? null}
          updateState={ffmpegState}
          progressDetail={ffmpegState === "downloading" ? progressDetail : null}
          onUpdate={() => handleUpdateClick("ffmpeg")}
          disabled={updating || checkMutation.isPending}
        />
      </div>

      {/* Error message */}
      {errorMessage && <p className="text-xs text-red-accent">{errorMessage}</p>}

      {/* Check for updates button */}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => checkMutation.mutate()}
          disabled={checkMutation.isPending || updating}
          className="rounded-lg bg-surface-elevated px-4 py-2 text-xs font-semibold text-text-primary border border-border transition-opacity hover:opacity-90 disabled:opacity-40 flex items-center gap-1.5"
        >
          {checkMutation.isPending ? <Spinner /> : "Check for Updates"}
        </button>
        {checkMutation.isSuccess && updateCheck?.ytDlp.error && (
          <span className="text-xs text-red-accent">yt-dlp: {updateCheck.ytDlp.error}</span>
        )}
        {checkMutation.isSuccess && updateCheck?.ffmpeg.error && (
          <span className="text-xs text-red-accent">FFmpeg: {updateCheck.ffmpeg.error}</span>
        )}
        {checkMutation.isSuccess &&
          !updateCheck?.ytDlp.error &&
          !updateCheck?.ffmpeg.error &&
          !updateCheck?.ytDlp.updateAvailable &&
          !updateCheck?.ffmpeg.updateAvailable && (
            <span className="text-xs text-green-accent">Everything is up to date</span>
          )}
      </div>

      {/* Cancel button */}
      {updating && (
        <button
          type="button"
          onClick={() => {
            cancelBinaryUpdate().catch(() => {});
          }}
          className="self-start rounded-lg bg-red-accent/20 px-4 py-2 text-xs font-semibold text-red-accent border border-red-accent/30 transition-opacity hover:opacity-90"
        >
          Cancel Update
        </button>
      )}

      {/* Auto-update schedule */}
      <div className="border-t border-border pt-4 flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <div className="flex flex-col gap-0.5">
            <span className="text-xs font-semibold text-text-primary">Auto-Update Schedule</span>
            <span className="text-xs text-text-muted">
              Automatically check and update binaries daily.
            </span>
          </div>
          <button
            type="button"
            onClick={() =>
              autoUpdateMutation.mutate({
                enabled: !(autoUpdateConfig?.enabled ?? false),
              })
            }
            disabled={autoUpdateMutation.isPending}
            className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${
              autoUpdateConfig?.enabled ? "bg-green-accent" : "bg-border"
            } disabled:opacity-40`}
            aria-label={autoUpdateConfig?.enabled ? "Disable auto-update" : "Enable auto-update"}
          >
            <span
              className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform ${
                autoUpdateConfig?.enabled ? "translate-x-4" : "translate-x-0.5"
              }`}
            />
          </button>
        </div>

        {autoUpdateConfig?.enabled && (
          <div className="flex items-center gap-3">
            <span className="text-xs text-text-muted">Update at:</span>
            <button
              type="button"
              onClick={() => {
                setPendingTime(autoUpdateConfig.time ?? "03:00");
                setShowTimePicker(true);
              }}
              className="rounded-lg bg-surface-elevated px-3 py-1.5 text-sm font-mono font-semibold text-text-primary border border-border transition-opacity hover:opacity-90"
            >
              {autoUpdateConfig.time ?? "03:00"}
            </button>
            <span className="text-xs text-text-muted">daily</span>
          </div>
        )}
      </div>

      {/* Time picker bottom sheet */}
      <BottomSheet
        open={showTimePicker}
        onClose={() => setShowTimePicker(false)}
        title="Auto-Update Time"
      >
        <div className="flex flex-col items-center gap-5">
          <TimePicker value={pendingTime} onChange={setPendingTime} label="Auto-update time" />
          <button
            type="button"
            onClick={() => {
              autoUpdateMutation.mutate({ time: pendingTime });
              setShowTimePicker(false);
            }}
            disabled={autoUpdateMutation.isPending}
            className="w-full rounded-lg bg-green-accent px-4 py-2.5 text-sm font-semibold text-black transition-opacity hover:opacity-90 disabled:opacity-40"
          >
            Save
          </button>
        </div>
      </BottomSheet>

      {/* Confirmation dialog */}
      {confirmBinary && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60">
          <div className="rounded-xl bg-surface p-5 flex flex-col gap-4 max-w-sm w-full mx-4 border border-border shadow-lg">
            <span className="text-sm font-semibold text-text-primary">
              Update {confirmBinary === "yt-dlp" ? "yt-dlp" : "FFmpeg"}
            </span>
            <p className="text-xs text-amber-accent leading-relaxed">
              If the app is still functioning normally, this update is not necessary. Playback will
              be stopped during the update.
            </p>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs text-text-muted" htmlFor="confirm-update-input">
                Type <span className="font-semibold text-text-primary">update</span> to confirm
              </label>
              <input
                id="confirm-update-input"
                type="text"
                value={confirmInput}
                onChange={(e) => setConfirmInput(e.target.value)}
                placeholder="update"
                // biome-ignore lint/a11y/noAutofocus: modal input needs immediate focus
                autoFocus
                className="rounded-lg border border-border bg-surface-elevated px-3 py-2 text-sm text-text-primary focus:outline-none focus:ring-1 focus:ring-green-accent"
              />
            </div>
            <div className="flex items-center gap-3 justify-end">
              <button
                type="button"
                onClick={() => {
                  setConfirmBinary(null);
                  setConfirmInput("");
                }}
                className="rounded-lg px-4 py-2 text-xs font-semibold text-text-muted transition-opacity hover:opacity-90"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmUpdate}
                disabled={confirmInput !== "update"}
                className="rounded-lg bg-green-accent px-4 py-2 text-xs font-semibold text-black transition-opacity hover:opacity-90 disabled:opacity-40"
              >
                Confirm Update
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// --- Binary Card ---

interface BinaryCardProps {
  label: string;
  version: string | null;
  loading: boolean;
  update: {
    current: string | null;
    latest: string | null;
    updateAvailable: boolean;
  } | null;
  updateState: UpdateState;
  progressDetail: string | null;
  onUpdate: () => void;
  disabled: boolean;
}

function BinaryCard({
  label,
  version,
  loading,
  update,
  updateState,
  progressDetail,
  onUpdate,
  disabled,
}: BinaryCardProps): ReactNode {
  return (
    <div className="rounded-lg bg-surface-elevated p-3 flex items-center justify-between gap-3">
      <div className="flex flex-col gap-0.5">
        <span className="text-sm font-semibold text-text-primary">{label}</span>
        {loading ? (
          <span className="text-xs text-text-muted">Loading...</span>
        ) : version ? (
          <span className="text-xs text-text-muted font-mono">{version}</span>
        ) : (
          <span className="text-xs text-red-accent">Not found</span>
        )}

        {/* Update info */}
        {update?.updateAvailable && updateState === "idle" && (
          <span className="text-xs text-amber-accent">Update available: {update.latest}</span>
        )}

        {/* Update progress */}
        {updateState !== "idle" && updateState !== "done" && updateState !== "error" && (
          <span className="text-xs text-blue-accent">
            {updateStateLabels[updateState]}
            {progressDetail && ` ${progressDetail}`}
          </span>
        )}

        {updateState === "done" && (
          <span className="text-xs text-green-accent">{updateStateLabels[updateState]}</span>
        )}

        {updateState === "error" && (
          <span className="text-xs text-red-accent">{updateStateLabels[updateState]}</span>
        )}
      </div>

      {/* Update button */}
      {update?.updateAvailable && (updateState === "idle" || updateState === "error") && (
        <button
          type="button"
          onClick={onUpdate}
          disabled={disabled}
          className="rounded-lg bg-green-accent px-3 py-1.5 text-xs font-semibold text-black transition-opacity hover:opacity-90 disabled:opacity-40"
        >
          Update
        </button>
      )}
    </div>
  );
}
