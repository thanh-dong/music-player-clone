import type { VoiceBotStatus, VoiceTemplate } from "@music-player/shared";
import {
  REALTIME_POLL_INTERVAL_MS,
  SocketEvent,
  VOICE_BOT_MAX_VOLUME,
  VOICE_TEMPLATES,
} from "@music-player/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { formatDistanceToNow } from "date-fns";
import { Plus, Trash2 } from "lucide-react";
import type { ReactNode } from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import { AdminNav } from "../../../components/AdminNav.js";
import { PageWrapper } from "../../../components/PageWrapper.js";
import { RouteErrorFallback } from "../../../components/RouteErrorFallback.js";
import { requireAdmin } from "../../../lib/admin.js";
import { socket } from "../../../lib/socket.js";
import {
  addVoiceBotTemplate,
  deleteVoiceBotTemplate,
  getVoiceBotStatus,
  setVoiceBotVolume,
  testVoiceBotAnnouncement,
  toggleVoiceBot,
} from "../../../lib/voice-bot.js";

export const Route = createFileRoute("/_app/admin/voice-bot")({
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
  component: VoiceBotPage,
});

function Spinner(): ReactNode {
  return (
    <svg
      className="animate-spin h-3.5 w-3.5"
      viewBox="0 0 24 24"
      fill="none"
      role="img"
      aria-label="Loading"
    >
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path
        className="opacity-75"
        fill="currentColor"
        d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
      />
    </svg>
  );
}

function VoiceBotPage(): ReactNode {
  const queryClient = useQueryClient();

  const { data: status } = useQuery<VoiceBotStatus>({
    queryKey: ["admin", "voice-bot", "status"],
    queryFn: () => getVoiceBotStatus(),
    staleTime: REALTIME_POLL_INTERVAL_MS,
  });

  // Socket listeners for real-time updates
  useEffect(() => {
    function handleStatusUpdate(): void {
      queryClient.invalidateQueries({ queryKey: ["admin", "voice-bot", "status"] });
    }
    function handleVolumeUpdate(): void {
      queryClient.invalidateQueries({ queryKey: ["admin", "voice-bot", "status"] });
    }
    socket.on(SocketEvent.VOICE_BOT_STATUS, handleStatusUpdate);
    socket.on(SocketEvent.VOICE_BOT_VOLUME, handleVolumeUpdate);
    return () => {
      socket.off(SocketEvent.VOICE_BOT_STATUS, handleStatusUpdate);
      socket.off(SocketEvent.VOICE_BOT_VOLUME, handleVolumeUpdate);
    };
  }, [queryClient]);

  return (
    <PageWrapper title="Voice Bot Settings" subtitle="Configure Vietnamese voice announcements">
      <AdminNav />
      <div className="flex flex-col gap-4">
        <EnableToggleSection enabled={status?.enabled ?? true} />
        <VolumeSection volume={status?.volume ?? 1.0} />
        <TemplateSection templates={status?.templates ?? VOICE_TEMPLATES} />
        <TestAnnouncementSection />
        <StatsSection stats={status?.stats ?? null} />
      </div>
    </PageWrapper>
  );
}

// ── Enable/Disable Toggle ────────────────────────────────────────────

interface EnableToggleSectionProps {
  enabled: boolean;
}

function EnableToggleSection({ enabled }: EnableToggleSectionProps): ReactNode {
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: (newEnabled: boolean) => toggleVoiceBot({ data: { enabled: newEnabled } }),
    onSuccess: (updated) => {
      queryClient.setQueryData(["admin", "voice-bot", "status"], updated);
    },
  });

  return (
    <div className="rounded-xl bg-surface p-4 flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <span className="text-sm font-semibold text-text-primary">Voice Bot</span>
        <span className="text-xs text-text-muted">
          Enable or disable Vietnamese voice announcements before each song.
        </span>
      </div>
      <div className="flex items-center gap-3">
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-label="Enable voice bot announcements"
          onClick={() => mutation.mutate(!enabled)}
          disabled={mutation.isPending}
          className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-green-accent focus:ring-offset-2 focus:ring-offset-surface disabled:opacity-40 ${
            enabled ? "bg-green-accent" : "bg-border"
          }`}
        >
          <span
            className={`inline-block h-4 w-4 rounded-full bg-white transition-transform duration-200 ${
              enabled ? "translate-x-6" : "translate-x-1"
            }`}
          />
        </button>
        <span className="text-sm text-text-primary">{enabled ? "Enabled" : "Disabled"}</span>
        {mutation.isPending && <Spinner />}
      </div>
    </div>
  );
}

// ── Volume Slider ────────────────────────────────────────────────────

interface VolumeSectionProps {
  volume: number;
}

function VolumeSection({ volume }: VolumeSectionProps): ReactNode {
  const queryClient = useQueryClient();
  const [localVolume, setLocalVolume] = useState<number | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const displayVolume = localVolume ?? volume;
  const percentage = Math.round(displayVolume * 100);

  const mutation = useMutation({
    mutationFn: (vol: number) => setVoiceBotVolume({ data: { volume: vol } }),
    onSuccess: (updated) => {
      queryClient.setQueryData(["admin", "voice-bot", "status"], updated);
    },
  });

  const mutateRef = useRef(mutation.mutate);
  mutateRef.current = mutation.mutate;

  const debouncedSave = useCallback((vol: number) => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      mutateRef.current(vol);
    }, 300);
  }, []);

  // Cleanup timeout on unmount
  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);

  function handleChange(e: React.ChangeEvent<HTMLInputElement>): void {
    const val = Number.parseFloat(e.target.value);
    setLocalVolume(val);
    debouncedSave(val);
  }

  return (
    <div className="rounded-xl bg-surface p-4 flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <span className="text-sm font-semibold text-text-primary">Volume</span>
        <span className="text-xs text-text-muted">
          Adjust announcement volume (0% - {Math.round(VOICE_BOT_MAX_VOLUME * 100)}%).
        </span>
      </div>
      <div className="flex items-center gap-4">
        <input
          type="range"
          min={0}
          max={VOICE_BOT_MAX_VOLUME}
          step={0.05}
          value={displayVolume}
          onChange={handleChange}
          aria-label={`Voice bot volume ${percentage}%`}
          className="flex-1 h-2 accent-green-accent cursor-pointer"
        />
        <span className="text-sm font-mono font-semibold text-text-primary w-12 text-right">
          {percentage}%
        </span>
        {mutation.isPending && <Spinner />}
      </div>
    </div>
  );
}

// ── Template Preview ─────────────────────────────────────────────────

const placeholderStyles: Record<string, string> = {
  song: "font-semibold text-green-accent",
  user: "font-semibold text-blue-accent",
};

function highlightTemplate(template: string): ReactNode[] {
  const parts: ReactNode[] = [];
  const regex = /\{\{(song|user)\}\}/g;
  let lastIndex = 0;
  let match = regex.exec(template);

  while (match !== null) {
    if (match.index > lastIndex) {
      parts.push(template.slice(lastIndex, match.index));
    }
    const key = match[1];
    parts.push(
      <span key={`${match.index}-${key}`} className={placeholderStyles[key] ?? ""}>
        {`{{${key}}}`}
      </span>,
    );
    lastIndex = regex.lastIndex;
    match = regex.exec(template);
  }

  if (lastIndex < template.length) {
    parts.push(template.slice(lastIndex));
  }

  return parts;
}

interface TemplateSectionProps {
  templates: VoiceTemplate[];
}

function TemplateSection({ templates }: TemplateSectionProps): ReactNode {
  const queryClient = useQueryClient();
  const [newTemplate, setNewTemplate] = useState("");
  const [addError, setAddError] = useState<string | null>(null);

  const builtInIds = new Set(VOICE_TEMPLATES.map((t) => t.id));

  const addMutation = useMutation({
    mutationFn: (template: string) => addVoiceBotTemplate({ data: { template } }),
    onSuccess: () => {
      setNewTemplate("");
      setAddError(null);
      queryClient.invalidateQueries({ queryKey: ["admin", "voice-bot", "status"] });
    },
    onError: (err) => {
      setAddError(err instanceof Error ? err.message : "Failed to add template");
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteVoiceBotTemplate({ data: { id } }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "voice-bot", "status"] });
    },
  });

  function handleAdd(): void {
    const trimmed = newTemplate.trim();
    if (!trimmed) return;
    if (!trimmed.includes("{{song}}") || !trimmed.includes("{{user}}")) {
      setAddError("Template must contain both {{song}} and {{user}} placeholders");
      return;
    }
    setAddError(null);
    addMutation.mutate(trimmed);
  }

  return (
    <div className="rounded-xl bg-surface p-4 flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <span className="text-sm font-semibold text-text-primary">Templates</span>
        <span className="text-xs text-text-muted">
          Vietnamese announcement templates. A random template is used for each song. Use{" "}
          <span className="font-mono text-green-accent">{"{{song}}"}</span> and{" "}
          <span className="font-mono text-blue-accent">{"{{user}}"}</span> as placeholders.
        </span>
      </div>

      {/* Existing templates */}
      <div className="flex flex-col gap-2">
        {templates.map((t) => (
          <div
            key={t.id}
            className="rounded-lg bg-surface-elevated px-3 py-2 text-sm text-text-secondary flex items-start gap-2"
          >
            <div className="flex-1">
              <span className="text-xs font-mono text-text-muted mr-2">{t.id}</span>
              {highlightTemplate(t.template)}
            </div>
            {!builtInIds.has(t.id) && (
              <button
                type="button"
                onClick={() => deleteMutation.mutate(t.id)}
                disabled={deleteMutation.isPending}
                className="shrink-0 mt-0.5 cursor-pointer text-text-muted hover:text-red-accent transition-colors disabled:opacity-40"
                aria-label={`Delete template ${t.id}`}
              >
                <Trash2 size={14} />
              </button>
            )}
          </div>
        ))}
      </div>

      {/* Add new template */}
      <div className="flex flex-col gap-2 border-t border-border pt-3">
        <span className="text-xs font-semibold text-text-primary">Add custom template</span>
        <div className="flex gap-2">
          <input
            type="text"
            value={newTemplate}
            onChange={(e) => setNewTemplate(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") handleAdd();
            }}
            placeholder="Xin chào! {{user}} vừa bật {{song}}. Nghe thôi nào!"
            className="flex-1 rounded-lg bg-surface-elevated px-3 py-2 text-sm text-text-primary placeholder:text-text-muted/50 outline-none focus:ring-1 focus:ring-green-accent"
          />
          <button
            type="button"
            onClick={handleAdd}
            disabled={addMutation.isPending || !newTemplate.trim()}
            className="shrink-0 rounded-lg bg-green-accent px-3 py-2 text-xs font-semibold text-black transition-opacity hover:opacity-90 disabled:opacity-40 flex items-center gap-1 cursor-pointer"
          >
            {addMutation.isPending ? <Spinner /> : <Plus size={14} />}
            Add
          </button>
        </div>
        {addError && <span className="text-xs text-red-accent">{addError}</span>}
      </div>
    </div>
  );
}

// ── Test Announcement ────────────────────────────────────────────────

function TestAnnouncementSection(): ReactNode {
  const [generatedText, setGeneratedText] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const mutation = useMutation({
    mutationFn: () => testVoiceBotAnnouncement(),
    onSuccess: (result) => {
      setGeneratedText(result.text);
      // Play the returned audio
      if (audioRef.current) {
        audioRef.current.pause();
      }
      const audio = new Audio(`data:audio/mp3;base64,${result.audioData}`);
      audioRef.current = audio;
      audio.play().catch(() => {
        // Browser may block autoplay
      });
    },
  });

  // Cleanup audio on unmount
  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
    };
  }, []);

  return (
    <div className="rounded-xl bg-surface p-4 flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <span className="text-sm font-semibold text-text-primary">Test Announcement</span>
        <span className="text-xs text-text-muted">
          Generate and play a sample announcement to test the voice bot.
        </span>
      </div>
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => mutation.mutate()}
          disabled={mutation.isPending}
          className="rounded-lg bg-green-accent px-4 py-2 text-xs font-semibold text-black transition-opacity hover:opacity-90 disabled:opacity-40 flex items-center gap-1.5"
        >
          {mutation.isPending ? <Spinner /> : "Test Announcement"}
        </button>
        {mutation.isError && (
          <span className="text-xs text-red-accent">
            {mutation.error instanceof Error ? mutation.error.message : "Test failed"}
          </span>
        )}
      </div>
      {generatedText && (
        <div className="rounded-lg bg-surface-elevated px-3 py-2 text-sm text-text-secondary">
          <span className="text-xs text-text-muted block mb-1">Generated text:</span>
          {generatedText}
        </div>
      )}
    </div>
  );
}

// ── Stats Display ────────────────────────────────────────────────────

interface StatsSectionProps {
  stats: VoiceBotStatus["stats"] | null;
}

function StatsSection({ stats }: StatsSectionProps): ReactNode {
  if (!stats) return null;

  const lastPlayedDisplay = stats.lastPlayedAt
    ? formatDistanceToNow(new Date(stats.lastPlayedAt), { addSuffix: true })
    : "Never";

  return (
    <div className="rounded-xl bg-surface p-4 flex flex-col gap-3">
      <span className="text-sm font-semibold text-text-primary">Statistics</span>
      <div className="flex flex-wrap gap-4">
        <div className="flex flex-col gap-0.5">
          <span className="text-xs text-text-muted">Announcements today</span>
          <span className="text-lg font-semibold text-text-primary">
            {stats.announcementsToday}
          </span>
        </div>
        <div className="flex flex-col gap-0.5">
          <span className="text-xs text-text-muted">Last played</span>
          <span className="text-sm font-semibold text-text-primary">{lastPlayedDisplay}</span>
        </div>
      </div>
    </div>
  );
}
