# Shared Page Wrapper + Weather Badge — Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** Extract the dashboard header (greeting + badges row) into a shared `PageWrapper` component used by all pages, and add a weather badge via wttr.in.

**Architecture:** Create a `PageWrapper` component that owns the greeting, weather badge, and metric badges (reset countdown, song limit, queue count, jamming listeners). It fetches its own dashboard stats via `useQuery` (sharing the TanStack Query cache with the dashboard). Each page wraps its content with `<PageWrapper>`. The dashboard page loses its inline header; all other pages gain the shared header.

**Tech Stack:** React 19, TanStack Query, Tailwind v4, lucide-react, wttr.in API (no key)

---

## Task 1: Create the `useWeather` hook

**Files:**
- Create: `packages/web/src/hooks/useWeather.ts`

**Step 1: Create the hook file**

```typescript
// packages/web/src/hooks/useWeather.ts
import { useEffect, useState } from "react";

const WEATHER_CACHE_KEY = "weather-cache";
const WEATHER_CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes

interface WeatherData {
  tempC: string;
  icon: string;
}

interface CachedWeather {
  data: WeatherData;
  timestamp: number;
}

const WEATHER_CODE_ICONS: Record<string, string> = {
  "113": "☀️",
  "116": "⛅",
  "119": "☁️",
  "122": "☁️",
  "143": "🌫️",
  "176": "🌦️",
  "179": "🌨️",
  "182": "🌨️",
  "185": "🌨️",
  "200": "⛈️",
  "227": "🌨️",
  "230": "🌨️",
  "248": "🌫️",
  "260": "🌫️",
  "263": "🌧️",
  "266": "🌧️",
  "281": "🌧️",
  "284": "🌧️",
  "293": "🌧️",
  "296": "🌧️",
  "299": "🌧️",
  "302": "🌧️",
  "305": "🌧️",
  "308": "🌧️",
  "311": "🌧️",
  "314": "🌧️",
  "317": "🌧️",
  "320": "🌨️",
  "323": "🌨️",
  "326": "🌨️",
  "329": "🌨️",
  "332": "🌨️",
  "335": "🌨️",
  "338": "🌨️",
  "350": "🌧️",
  "353": "🌧️",
  "356": "🌧️",
  "359": "🌧️",
  "362": "🌧️",
  "365": "🌧️",
  "368": "🌨️",
  "371": "🌨️",
  "374": "🌧️",
  "377": "🌧️",
  "386": "⛈️",
  "389": "⛈️",
  "392": "⛈️",
  "395": "⛈️",
};

function getCachedWeather(): WeatherData | null {
  try {
    const raw = localStorage.getItem(WEATHER_CACHE_KEY);
    if (!raw) return null;
    const cached: CachedWeather = JSON.parse(raw);
    if (Date.now() - cached.timestamp > WEATHER_CACHE_TTL_MS) {
      localStorage.removeItem(WEATHER_CACHE_KEY);
      return null;
    }
    return cached.data;
  } catch {
    return null;
  }
}

function setCachedWeather(data: WeatherData): void {
  const cached: CachedWeather = { data, timestamp: Date.now() };
  localStorage.setItem(WEATHER_CACHE_KEY, JSON.stringify(cached));
}

export function useWeather(): WeatherData | null {
  const [weather, setWeather] = useState<WeatherData | null>(() => getCachedWeather());

  useEffect(() => {
    const cached = getCachedWeather();
    if (cached) {
      setWeather(cached);
      return;
    }

    const controller = new AbortController();

    fetch("https://wttr.in/Ho+Chi+Minh+City?format=j1", {
      signal: controller.signal,
    })
      .then((res) => {
        if (!res.ok) throw new Error("Weather fetch failed");
        return res.json();
      })
      .then((json) => {
        const current = json?.current_condition?.[0];
        if (!current) return;
        const code = current.weatherCode as string;
        const data: WeatherData = {
          tempC: current.temp_C as string,
          icon: WEATHER_CODE_ICONS[code] ?? "🌤️",
        };
        setCachedWeather(data);
        setWeather(data);
      })
      .catch(() => {
        // Silently fail — badge stays hidden
      });

    return () => controller.abort();
  }, []);

  // Refresh every 30 minutes
  useEffect(() => {
    const interval = setInterval(() => {
      fetch("https://wttr.in/Ho+Chi+Minh+City?format=j1")
        .then((res) => {
          if (!res.ok) throw new Error("Weather fetch failed");
          return res.json();
        })
        .then((json) => {
          const current = json?.current_condition?.[0];
          if (!current) return;
          const code = current.weatherCode as string;
          const data: WeatherData = {
            tempC: current.temp_C as string,
            icon: WEATHER_CODE_ICONS[code] ?? "🌤️",
          };
          setCachedWeather(data);
          setWeather(data);
        })
        .catch(() => {});
    }, WEATHER_CACHE_TTL_MS);

    return () => clearInterval(interval);
  }, []);

  return weather;
}
```

**Step 2: Type-check**

Run: `pnpm -r typecheck`
Expected: No errors

**Step 3: Commit**

```bash
git add packages/web/src/hooks/useWeather.ts
git commit -m "feat: add useWeather hook with wttr.in integration and localStorage cache"
```

---

## Task 2: Create the `PageWrapper` component

**Files:**
- Create: `packages/web/src/components/PageWrapper.tsx`

**Context:** This component extracts the header from `packages/web/src/routes/_app/index.tsx` lines 98–219 (`DashboardHeader` + `useResetCountdown` + `computeCountdown`). It fetches its own `DashboardStats` via `useQuery` (sharing cache with dashboard). It renders the greeting, weather badge, metric badges, jamming dropdown, then `{children}`.

**Step 1: Create the component**

```typescript
// packages/web/src/components/PageWrapper.tsx
import type { DashboardStats } from "@music-player/shared";
import { DAILY_SONG_LIMIT, HCM_TIMEZONE, REALTIME_POLL_INTERVAL_MS } from "@music-player/shared";
import { useQuery } from "@tanstack/react-query";
import { Clock, Disc, Headphones, Heart } from "lucide-react";
import type { ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import { useListenerList } from "../hooks/useListenerCount.js";
import { useWeather } from "../hooks/useWeather.js";
import { fetchDashboardStats } from "../lib/playlist.js";

interface PageWrapperProps {
  children: ReactNode;
}

export function PageWrapper({ children }: PageWrapperProps): ReactNode {
  const { data: stats } = useQuery<DashboardStats>({
    queryKey: ["dashboard-stats"],
    queryFn: () => fetchDashboardStats(),
    staleTime: REALTIME_POLL_INTERVAL_MS,
  });

  const userLimit = stats?.user_song_limit ?? DAILY_SONG_LIMIT;

  return (
    <div className="flex flex-col gap-5">
      <SharedHeader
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
  userSongsToday: number;
  userLimit: number;
  queueLength: number;
}

function SharedHeader({
  userSongsToday,
  userLimit,
  queueLength,
}: SharedHeaderProps): ReactNode {
  const resetCountdown = useResetCountdown();
  const listeners = useListenerList();
  const weather = useWeather();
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
    <div className="flex items-center justify-between">
      <div className="flex flex-col gap-0.5">
        <h1 className="font-jakarta text-2xl font-bold text-text-primary">{getGreeting()}!</h1>
        <p className="text-[13px] text-text-secondary">
          Here&apos;s what&apos;s playing at the office today
        </p>
      </div>
      <div className="flex items-center gap-3">
        {weather && (
          <div className="flex items-center gap-2 rounded-full bg-surface px-3.5 py-1.5">
            <span className="text-sm">{weather.icon}</span>
            <span className="font-mono text-[11px] font-medium text-text-secondary">
              {weather.tempC}°C
            </span>
          </div>
        )}
        <div className="flex items-center gap-2 rounded-full bg-surface px-3.5 py-1.5">
          <Clock size={14} className="text-green-accent" />
          <span
            suppressHydrationWarning
            className="font-mono text-[11px] font-medium text-text-secondary"
          >
            {resetCountdown}
          </span>
        </div>
        {userLimit > 0 && (
          <div className="flex items-center gap-2 rounded-full bg-surface px-3.5 py-1.5">
            <Disc size={14} className="text-orange-accent" />
            <span className="font-mono text-[11px] font-medium text-text-secondary">
              {userSongsToday}/{userLimit} added
            </span>
          </div>
        )}
        <div className="flex items-center gap-2 rounded-full bg-surface px-3.5 py-1.5">
          <Heart size={14} className="text-red-accent" />
          <span className="font-mono text-[11px] font-medium text-text-secondary">
            {queueLength} {queueLength === 1 ? "song" : "songs"} in queue
          </span>
        </div>
        <div ref={dropdownRef} className="relative">
          <button
            type="button"
            onClick={() => setDropdownOpen((prev) => !prev)}
            className="relative flex cursor-pointer items-center gap-2 rounded-full bg-surface px-3.5 py-1.5 transition-colors hover:bg-surface-hover"
            aria-label={`${listeners.length} jamming`}
          >
            {listeners.length > 0 && (
              <span className="absolute -top-0.5 -right-0.5 flex h-2.5 w-2.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-green-accent opacity-75" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-green-accent" />
              </span>
            )}
            <Headphones size={14} className="text-green-accent" />
            <span className="font-mono text-[11px] font-medium text-text-secondary">
              {listeners.length} Jamming
            </span>
          </button>
          {dropdownOpen && (
            <div className="absolute right-0 top-full z-50 mt-2 w-64 rounded-xl border border-border bg-surface p-2 shadow-lg">
              {listeners.length === 0 ? (
                <p className="px-3 py-4 text-center text-[12px] text-text-muted">
                  No one is jamming right now
                </p>
              ) : (
                <ul className="flex max-h-60 flex-col gap-0.5 overflow-y-auto">
                  {listeners.map((listener) => (
                    <li
                      key={listener.slack_id}
                      className="flex items-center gap-2.5 rounded-lg px-3 py-2"
                    >
                      {listener.avatar_url ? (
                        <img
                          src={listener.avatar_url}
                          alt={listener.display_name}
                          className="h-7 w-7 shrink-0 rounded-full object-cover"
                          loading="lazy"
                        />
                      ) : (
                        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-surface-elevated text-[10px] font-bold text-text-muted">
                          {listener.display_name.charAt(0).toUpperCase()}
                        </div>
                      )}
                      <span className="truncate text-[13px] font-medium text-text-primary">
                        {listener.display_name}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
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

function useResetCountdown(): string {
  const [countdown, setCountdown] = useState(() => computeCountdown());

  useEffect(() => {
    const interval = setInterval(() => {
      setCountdown(computeCountdown());
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  return countdown;
}

const HCM_TIME_FORMATTER = new Intl.DateTimeFormat("en-US", {
  timeZone: HCM_TIMEZONE,
  hour: "numeric",
  minute: "numeric",
  second: "numeric",
  hour12: false,
});

function computeCountdown(): string {
  const now = new Date();
  const parts = HCM_TIME_FORMATTER.formatToParts(now);
  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
  const minute = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  const second = Number(parts.find((p) => p.type === "second")?.value ?? 0);
  const totalSecondsLeft = 24 * 3600 - (hour * 3600 + minute * 60 + second);
  const h = Math.floor(totalSecondsLeft / 3600);
  const m = Math.floor((totalSecondsLeft % 3600) / 60);
  const s = totalSecondsLeft % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}
```

**Step 2: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 3: Commit**

```bash
git add packages/web/src/components/PageWrapper.tsx
git commit -m "feat: add PageWrapper component with shared header and weather badge"
```

---

## Task 3: Update dashboard page to use `PageWrapper`

**Files:**
- Modify: `packages/web/src/routes/_app/index.tsx`

**What changes:**
1. Remove the `DashboardHeader` component (lines 100–219)
2. Remove the `getGreeting` function (lines 29–34)
3. Remove the `useResetCountdown` hook, `HCM_TIME_FORMATTER`, and `computeCountdown` (lines 278–312)
4. Remove imports no longer needed: `Clock`, `Disc`, `Headphones`, `Heart`, `useListenerList`, `useRef`, `useState` (if no longer used), `HCM_TIMEZONE`
5. Wrap the dashboard content with `<PageWrapper>`
6. Remove the `<DashboardHeader ... />` call from `DashboardPage`

**Step 1: Update the dashboard page**

The `DashboardPage` component becomes:

```typescript
function DashboardPage(): ReactNode {
  const { user } = Route.useRouteContext();
  const loaderData = Route.useLoaderData();

  const { data: stats, isPending: isStatsPending } = useQuery({
    queryKey: ["dashboard-stats"],
    queryFn: () => fetchDashboardStats(),
    initialData: loaderData.stats,
    staleTime: REALTIME_POLL_INTERVAL_MS,
  });

  const { data: playlist } = useSuspenseQuery({
    queryKey: ["playlist-today"],
    queryFn: () => fetchTodayPlaylist(),
    initialData: loaderData.playlist,
    staleTime: REALTIME_POLL_INTERVAL_MS,
  });

  const { data: nowPlaying } = useQuery<NowPlaying | null>({
    queryKey: ["now-playing"],
    queryFn: () => fetchNowPlaying(),
    staleTime: REALTIME_POLL_INTERVAL_MS,
  });
  const userLimit = stats?.user_song_limit ?? DAILY_SONG_LIMIT;

  return (
    <PageWrapper>
      {/* Stats row */}
      {isStatsPending ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 md:gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: static skeleton list
            <Skeleton key={i} className="h-24 rounded-xl" />
          ))}
        </div>
      ) : (
        <StatsRow stats={stats ?? null} />
      )}

      {/* Add a Song */}
      <AddSongSection initialTodayCount={loaderData.todayCount} isAdmin={user?.is_admin ?? false} />

      {/* Playlist Queue */}
      <PlaylistQueueSection
        data={playlist ?? undefined}
        userId={user?.slack_id}
        isAdmin={user?.is_admin ?? false}
        nowPlayingId={nowPlaying?.id ?? null}
        nowPlayingStreamState={nowPlaying?.stream_state ?? null}
      />
    </PageWrapper>
  );
}
```

Remove these items from the file:
- `DashboardHeader` component and its `DashboardHeaderProps` interface
- `getGreeting` function
- `useResetCountdown` hook, `HCM_TIME_FORMATTER`, `computeCountdown`
- Unused imports: `Clock`, `Disc`, `Headphones`, `Heart`, `useRef`, `useState` from react, `useListenerList`, `HCM_TIMEZONE`
- Add import: `import { PageWrapper } from "../../components/PageWrapper.js";`

Keep: `StatsRow`, `StatCard`, and their interfaces — these are dashboard-specific.

**Step 2: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 3: Commit**

```bash
git add packages/web/src/routes/_app/index.tsx
git commit -m "refactor: use PageWrapper in dashboard, remove inline header"
```

---

## Task 4: Wrap leaderboard page with `PageWrapper`

**Files:**
- Modify: `packages/web/src/routes/_app/leaderboard.tsx`

**Step 1: Add import and wrap content**

Add to imports:
```typescript
import { PageWrapper } from "../../components/PageWrapper.js";
```

Find the `LeaderboardPage` component's return statement. Wrap the outermost element with `<PageWrapper>`. The existing content (header with period selector, two-column layout) becomes children of `PageWrapper`.

**Step 2: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 3: Commit**

```bash
git add packages/web/src/routes/_app/leaderboard.tsx
git commit -m "feat: wrap leaderboard page with PageWrapper"
```

---

## Task 5: Wrap history page with `PageWrapper`

**Files:**
- Modify: `packages/web/src/routes/_app/history.tsx`

**Step 1: Add import and wrap content**

Add to imports:
```typescript
import { PageWrapper } from "../../components/PageWrapper.js";
```

In `HistoryPage`, wrap the `<>...</>` fragment content with `<PageWrapper>`. The fragment can be replaced by `<PageWrapper>` directly.

**Step 2: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 3: Commit**

```bash
git add packages/web/src/routes/_app/history.tsx
git commit -m "feat: wrap history page with PageWrapper"
```

---

## Task 6: Wrap admin pages with `PageWrapper`

**Files:**
- Modify: `packages/web/src/routes/_app/admin/flagged.tsx`
- Modify: `packages/web/src/routes/_app/admin/blacklist.tsx`
- Modify: `packages/web/src/routes/_app/admin/users.tsx`
- Modify: `packages/web/src/routes/_app/admin/settings.tsx`

**Step 1: For each admin page**

Add to imports:
```typescript
import { PageWrapper } from "../../../components/PageWrapper.js";
```

Find each page component's return statement and wrap the outermost element with `<PageWrapper>`. These pages all have `<AdminNav />` as part of their content — that stays inside `PageWrapper` as a child.

**Step 2: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 3: Commit**

```bash
git add packages/web/src/routes/_app/admin/flagged.tsx packages/web/src/routes/_app/admin/blacklist.tsx packages/web/src/routes/_app/admin/users.tsx packages/web/src/routes/_app/admin/settings.tsx
git commit -m "feat: wrap all admin pages with PageWrapper"
```

---

## Task 7: Final verification

**Step 1: Full type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 2: Run web tests**

Run: `pnpm test:web`
Expected: All existing tests pass

**Step 3: Visual verification checklist**

- [ ] Dashboard shows greeting + weather badge + all existing badges
- [ ] Leaderboard, History pages show the shared header
- [ ] Admin pages (Flagged, Blacklist, Users, Settings) show the shared header
- [ ] Weather badge shows temp + icon (or hides gracefully if wttr.in fails)
- [ ] Reset countdown still ticks every second
- [ ] Jamming dropdown still opens/closes correctly
- [ ] Song limit badge only shows when limit > 0
- [ ] No duplicate headers on any page
