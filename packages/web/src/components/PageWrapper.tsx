import type { DashboardStats } from "@music-player/shared";
import { DAILY_SONG_LIMIT, REALTIME_POLL_INTERVAL_MS } from "@music-player/shared";
import { useQuery } from "@tanstack/react-query";
import { Headphones, Moon, Sun, Video } from "lucide-react";
import type { ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import { useKaraokeMode } from "../hooks/useKaraokeMode.js";
import { useListenerList } from "../hooks/useListenerCount.js";
import { useTheme } from "../hooks/useTheme.js";
import { useWeather } from "../hooks/useWeather.js";
import { getAvatarUrl } from "../lib/avatar.js";
import { useKaraokeOverlay } from "../lib/karaoke-overlay-context.js";
import { fetchDashboardStats, fetchNowPlaying } from "../lib/playlist.js";
import { HeartDoodle, SleepyHeadphonesDoodle, VinylDoodle } from "./doodles/index.js";

interface PageWrapperProps {
  title?: string;
  subtitle?: string;
  children: ReactNode;
}

export function PageWrapper({ title, subtitle, children }: PageWrapperProps): ReactNode {
  const { data: stats } = useQuery<DashboardStats>({
    queryKey: ["dashboard-stats"],
    queryFn: () => fetchDashboardStats(),
    staleTime: REALTIME_POLL_INTERVAL_MS,
  });

  const userLimit = stats?.user_song_limit ?? DAILY_SONG_LIMIT;

  return (
    <div className="flex flex-col gap-5">
      <SharedHeader
        title={title}
        subtitle={subtitle}
        userSongsToday={stats?.user_songs_today ?? 0}
        userLimit={userLimit}
        queueLength={stats?.queue_length ?? 0}
      />
      {children}
    </div>
  );
}

// ── Shared Header ─────────────────────────────────────────────────────

interface SharedHeaderProps {
  title?: string;
  subtitle?: string;
  userSongsToday: number;
  userLimit: number;
  queueLength: number;
}

function SharedHeader({
  title,
  subtitle,
  userSongsToday,
  userLimit,
  queueLength,
}: SharedHeaderProps): ReactNode {
  const listeners = useListenerList();
  const weather = useWeather();
  const { theme, toggleTheme } = useTheme();
  const { data: nowPlayingForKaraoke } = useQuery({
    queryKey: ["now-playing"],
    queryFn: () => fetchNowPlaying(),
    staleTime: REALTIME_POLL_INTERVAL_MS,
  });
  const { karaokeMode } = useKaraokeMode(
    nowPlayingForKaraoke?.karaoke_active,
    nowPlayingForKaraoke?.karaoke_video_ready,
  );
  const { showOverlay, setShowOverlay, onEnableKaraoke, onDisableKaraoke, isAdmin } =
    useKaraokeOverlay();
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!dropdownOpen) return;

    function handleClick(e: MouseEvent): void {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    }

    document.addEventListener("mousedown", handleClick);
    return () => {
      document.removeEventListener("mousedown", handleClick);
    };
  }, [dropdownOpen]);

  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex flex-col gap-0.5">
        <h1 className="font-serif text-3xl text-accent-primary">{title ?? `${getGreeting()}!`}</h1>
        <p className="text-sm-plus text-text-secondary">
          {subtitle ?? "Here's what's playing at the office today"}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2 sm:gap-3">
        {weather && (
          <div className="flex items-center gap-2 rounded-full bg-surface px-3.5 py-1.5 shadow-2xs">
            <span className="text-sm">{weather.icon}</span>
            <span className="font-mono text-xs-plus font-medium text-text-secondary">
              {weather.tempC}°C
            </span>
          </div>
        )}
        {userLimit > 0 && (
          <div className="flex items-center gap-2 rounded-full bg-surface px-3.5 py-1.5 shadow-2xs">
            <VinylDoodle className="h-4 w-4 text-orange-accent" />
            <span className="font-mono text-xs-plus font-medium text-text-secondary">
              {userSongsToday}/{userLimit} added
            </span>
          </div>
        )}
        <div className="flex items-center gap-2 rounded-full bg-surface px-3.5 py-1.5 shadow-2xs">
          <HeartDoodle className="h-4 w-4 text-red-accent" />
          <span className="font-mono text-xs-plus font-medium text-text-secondary">
            {queueLength} {queueLength === 1 ? "song" : "songs"} in queue
          </span>
        </div>
        <div ref={dropdownRef} className="relative">
          <button
            type="button"
            onClick={() => setDropdownOpen((prev) => !prev)}
            className="relative flex cursor-pointer items-center gap-2 rounded-full bg-surface px-3.5 py-1.5 shadow-2xs transition-colors hover:bg-surface-hover"
            aria-label={`${listeners.length} jamming`}
          >
            {listeners.length > 0 && (
              <span className="absolute -top-0.5 -right-0.5 flex h-2.5 w-2.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-accent-primary opacity-75" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-accent-primary" />
              </span>
            )}
            <SleepyHeadphonesDoodle className="h-4 w-4 text-accent-primary" />
            <span className="font-mono text-xs-plus font-medium text-text-secondary">
              {listeners.length} Jamming
            </span>
          </button>
          {dropdownOpen && (
            <div className="absolute right-0 top-full z-50 mt-2 w-64 rounded-xl border border-border bg-surface p-2 shadow-lg">
              {listeners.length === 0 ? (
                <div className="flex flex-col items-center gap-3 px-3 py-4">
                  <SleepyHeadphonesDoodle className="h-12 w-12 text-accent-secondary/60" />
                  <p className="text-center text-sm-tight text-text-muted">
                    No one is jamming right now
                  </p>
                </div>
              ) : (
                <ul className="flex max-h-60 flex-col gap-0.5 overflow-y-auto">
                  {listeners.map((listener) => (
                    <li
                      key={listener.slack_id}
                      className="flex items-center gap-2.5 rounded-lg px-3 py-2"
                    >
                      {(() => {
                        const avatarSrc = getAvatarUrl(
                          listener.display_name,
                          listener.avatar_url,
                          listener.avatar_style ?? null,
                          listener.avatar_seed ?? null,
                        );
                        return avatarSrc ? (
                          <img
                            src={avatarSrc}
                            alt={listener.display_name}
                            className="h-7 w-7 shrink-0 rounded-full object-cover"
                            loading="lazy"
                          />
                        ) : (
                          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-surface-elevated text-xs-tight font-bold text-text-muted">
                            {listener.display_name.charAt(0).toUpperCase()}
                          </div>
                        );
                      })()}
                      <span className="truncate text-sm-plus font-medium text-text-primary">
                        {listener.display_name}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
        {/* Audio / Video mode toggle + theme — grouped together */}
        <div className="flex items-center gap-1.5">
          {/* Mode indicator: admin gets full toggle; non-admin gets read-only current-mode icon */}
          {isAdmin ? (
            <div className="flex items-center gap-0.5 rounded-full bg-surface-elevated p-0.5 shadow-2xs">
              {/* Audio button */}
              <button
                type="button"
                onClick={karaokeMode ? onDisableKaraoke : undefined}
                disabled={!karaokeMode}
                title={karaokeMode ? "Exit karaoke — switch to audio" : "Audio mode (active)"}
                aria-label="Audio mode"
                className={`flex h-7 w-7 cursor-pointer items-center justify-center rounded-full transition-all ${
                  !karaokeMode
                    ? "bg-accent-primary text-white shadow-xs"
                    : "text-text-muted hover:bg-surface-hover hover:text-text-primary"
                }`}
              >
                <Headphones size={14} />
              </button>

              {/* Video button */}
              <button
                type="button"
                onClick={karaokeMode ? () => setShowOverlay(!showOverlay) : onEnableKaraoke}
                title={
                  karaokeMode ? (showOverlay ? "Hide video" : "Watch video") : "Enable karaoke mode"
                }
                aria-label={karaokeMode ? "Video mode (active)" : "Enable karaoke"}
                className={`flex h-7 w-7 cursor-pointer items-center justify-center rounded-full transition-all ${
                  karaokeMode
                    ? showOverlay
                      ? "bg-purple-500 text-white shadow-xs"
                      : "bg-purple-500/15 text-purple-400 hover:bg-purple-500/25"
                    : "text-text-muted hover:bg-surface-hover hover:text-text-primary"
                }`}
              >
                <Video size={14} />
              </button>
            </div>
          ) : (
            <div
              className="flex h-8 w-8 items-center justify-center rounded-full bg-surface shadow-2xs"
              title={karaokeMode ? "Video mode" : "Audio mode"}
            >
              {karaokeMode ? (
                <Video size={14} className="text-purple-400" />
              ) : (
                <Headphones size={14} className="text-accent-primary" />
              )}
            </div>
          )}

          {/* Theme toggle */}
          <button
            type="button"
            onClick={toggleTheme}
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-surface shadow-2xs transition-colors hover:bg-surface-hover"
            aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
          >
            {theme === "dark" ? (
              <Sun className="h-4 w-4 text-accent-primary" />
            ) : (
              <Moon className="h-4 w-4 text-text-secondary" />
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Helpers ───────────────────────────────────────────────────────────

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}
