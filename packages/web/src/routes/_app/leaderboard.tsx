import type {
  AchievementType,
  LeaderboardAchievementCard,
  LeaderboardPeriod,
  LeaderboardRanking,
} from "@music-player/shared";
import {
  ACHIEVEMENT_META,
  REALTIME_POLL_INTERVAL_MS,
  STREAK_DISPLAY_THRESHOLD,
} from "@music-player/shared";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Flame, Music, Sparkles, Star, Sunrise, Trophy, Undo2 } from "lucide-react";
import type { ReactNode } from "react";
import { useState } from "react";
import { StarDoodle, TrophyDoodle } from "../../components/doodles/index.js";
import { PageWrapper } from "../../components/PageWrapper.js";
import { RouteErrorFallback } from "../../components/RouteErrorFallback.js";
import { getAvatarUrl } from "../../lib/avatar.js";
import { fetchLeaderboardAchievements, fetchLeaderboardRankings } from "../../lib/leaderboard.js";
import { PagePending } from "../_app.js";

export const Route = createFileRoute("/_app/leaderboard")({
  errorComponent: RouteErrorFallback,
  pendingComponent: PagePending,
  loader: () =>
    Promise.all([
      fetchLeaderboardRankings({ data: { period: "week" } }),
      fetchLeaderboardAchievements(),
    ]),
  component: LeaderboardPage,
});

// ── Constants ────────────────────────────────────────────────────────

const PERIODS: { label: string; value: LeaderboardPeriod }[] = [
  { label: "This Week", value: "week" },
  { label: "This Month", value: "month" },
  { label: "All Time", value: "all" },
];

const tabVariants: Record<"active" | "inactive", string> = {
  active: "bg-green-accent text-page-bg font-semibold",
  inactive: "text-text-secondary font-medium",
};

const RANK_COLORS: Record<number, string> = {
  1: "text-green-accent",
  2: "text-text-secondary",
  3: "text-text-secondary",
};

const ACHIEVEMENT_ICONS: Record<AchievementType, typeof Trophy> = {
  dj_of_week: Trophy,
  crowd_pleaser: Star,
  early_bird: Sunrise,
  streak_keeper: Flame,
  genre_master: Music,
  hot_streak: Sparkles,
  comeback_kid: Undo2,
};

// ── Page ─────────────────────────────────────────────────────────────

function LeaderboardPage(): ReactNode {
  const [period, setPeriod] = useState<LeaderboardPeriod>("week");

  const { data: rankings } = useSuspenseQuery({
    queryKey: ["leaderboard-rankings", period],
    queryFn: () => fetchLeaderboardRankings({ data: { period } }),
    staleTime: REALTIME_POLL_INTERVAL_MS,
  });

  const { data: achievements } = useSuspenseQuery({
    queryKey: ["leaderboard-achievements"],
    queryFn: () => fetchLeaderboardAchievements(),
    staleTime: REALTIME_POLL_INTERVAL_MS,
  });

  return (
    <PageWrapper title="Leaderboard" subtitle="Top voters and music champions this week">
      <LeaderboardHeader period={period} onPeriodChange={setPeriod} />
      <div className="flex flex-1 flex-col gap-4 lg:flex-row lg:gap-6">
        <RankPanel rankings={rankings ?? []} />
        <AchievementPanel cards={achievements ?? []} />
      </div>
    </PageWrapper>
  );
}

// ── Header ───────────────────────────────────────────────────────────

interface LeaderboardHeaderProps {
  period: LeaderboardPeriod;
  onPeriodChange: (period: LeaderboardPeriod) => void;
}

function LeaderboardHeader({ period, onPeriodChange }: LeaderboardHeaderProps): ReactNode {
  return (
    <div className="flex justify-end">
      <div data-demo-target="leaderboard-tabs" className="flex gap-1 rounded-xl bg-surface p-1">
        {PERIODS.map(({ label, value }) => (
          <button
            key={value}
            type="button"
            onClick={() => onPeriodChange(value)}
            className={`cursor-pointer rounded-lg px-4 py-2 text-xs transition-colors duration-200 ${tabVariants[period === value ? "active" : "inactive"]}`}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}

// ── Rank Panel ───────────────────────────────────────────────────────

interface RankPanelProps {
  rankings: LeaderboardRanking[];
}

function RankPanel({ rankings }: RankPanelProps): ReactNode {
  return (
    <div
      data-demo-target="leaderboard-rankings"
      className="flex flex-1 flex-col gap-3 overflow-hidden rounded-xl bg-surface p-6"
    >
      <h2 className="font-jakarta text-lg font-bold text-text-primary">Top Voters</h2>
      <div className="flex flex-col gap-1.5 overflow-y-auto">
        {rankings.length === 0 && (
          <div className="flex flex-col items-center gap-4 py-8">
            <TrophyDoodle className="h-24 w-20 text-accent-primary/60" />
            <p className="text-center text-sm text-text-muted">No rankings yet</p>
            <p className="text-center text-xs text-text-secondary">
              Start voting to climb the ranks!
            </p>
          </div>
        )}
        {rankings.map((entry) => (
          <UserRow key={entry.slack_id} entry={entry} />
        ))}
      </div>
    </div>
  );
}

// ── User Row ─────────────────────────────────────────────────────────

interface UserRowProps {
  entry: LeaderboardRanking;
}

function UserRow({ entry }: UserRowProps): ReactNode {
  const rankColor = RANK_COLORS[entry.rank] ?? "text-text-muted";
  const achievement = entry.latest_achievement;
  const meta = achievement ? ACHIEVEMENT_META[achievement] : null;

  return (
    <div className="flex items-center gap-3 rounded-lg bg-surface-elevated px-4 py-2.5">
      <span className={`w-8 font-mono text-base font-bold ${rankColor}`}>#{entry.rank}</span>
      {(() => {
        const avatarSrc = getAvatarUrl(
          entry.display_name,
          entry.avatar_url,
          entry.avatar_style ?? null,
          entry.avatar_seed ?? null,
        );
        return avatarSrc ? (
          <img
            src={avatarSrc}
            alt={entry.display_name}
            className="h-9 w-9 rounded-full object-cover"
          />
        ) : (
          <div className="h-9 w-9 rounded-full bg-surface-hover" />
        );
      })()}
      <div className="flex flex-1 flex-col gap-0.5">
        <span className="text-sm font-semibold text-text-primary">{entry.display_name}</span>
        <span className="font-mono text-xs-plus text-text-secondary">
          {entry.points.toLocaleString()} pts
        </span>
      </div>
      {entry.streak_days >= STREAK_DISPLAY_THRESHOLD && <StreakBadge days={entry.streak_days} />}
      {meta && achievement && (
        <AchievementBadge name={meta.name} color={meta.color} icon={achievement} />
      )}
    </div>
  );
}

// ── Streak Badge ─────────────────────────────────────────────────────

interface StreakBadgeProps {
  days: number;
}

function StreakBadge({ days }: StreakBadgeProps): ReactNode {
  return (
    <div className="flex items-center gap-1.5 rounded-full bg-surface-elevated px-2.5 py-1">
      <Flame size={12} className="text-orange-accent" strokeWidth={2} />
      <span className="font-mono text-xs-plus font-semibold text-orange-accent">{days}d</span>
    </div>
  );
}

// ── Achievement Badge (inline on user row) ──────────────────────────

interface AchievementBadgeProps {
  name: string;
  color: string;
  icon: AchievementType;
}

function AchievementBadge({ name, color, icon }: AchievementBadgeProps): ReactNode {
  const Icon = ACHIEVEMENT_ICONS[icon];

  return (
    <div className="flex items-center gap-1.5 rounded-full bg-surface-elevated px-2.5 py-1">
      <Icon size={14} style={{ color }} />
      <span className="text-xs-plus font-semibold" style={{ color }}>
        {name}
      </span>
    </div>
  );
}

// ── Achievement Panel ────────────────────────────────────────────────

interface AchievementPanelProps {
  cards: LeaderboardAchievementCard[];
}

function AchievementPanel({ cards }: AchievementPanelProps): ReactNode {
  return (
    <div
      data-demo-target="leaderboard-achievements"
      className="flex w-full shrink-0 flex-col gap-5 overflow-hidden rounded-xl bg-surface p-6 lg:w-[400px]"
    >
      <div className="flex items-center gap-2">
        <h2 className="font-jakarta text-lg font-bold text-text-primary">Achievements</h2>
        <StarDoodle className="h-5 w-5 text-accent-secondary/60" />
      </div>
      {cards.map((card) => (
        <AchievementCard key={card.type} card={card} />
      ))}
    </div>
  );
}

// ── Achievement Card ────────────────────────────────────────────────

interface AchievementCardProps {
  card: LeaderboardAchievementCard;
}

function AchievementCard({ card }: AchievementCardProps): ReactNode {
  const Icon = ACHIEVEMENT_ICONS[card.type];

  return (
    <div className="flex items-center gap-3.5 rounded-lg bg-surface-elevated p-4">
      <div
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full"
        style={{ backgroundColor: card.icon_bg }}
      >
        <Icon size={22} style={{ color: card.color }} />
      </div>
      <div className="flex flex-1 flex-col gap-0.5">
        <span className="text-sm font-semibold" style={{ color: card.color }}>
          {card.name}
        </span>
        <span className="text-xs text-text-secondary">{card.description}</span>
        {card.latest_user && (
          <span className="mt-1 text-xs-plus text-text-muted">
            Awarded to @{card.latest_user.display_name}
          </span>
        )}
      </div>
    </div>
  );
}
