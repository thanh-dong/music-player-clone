# Streak Tracking Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** Track consecutive calendar days (HCM timezone) each user submits at least one song, update streak at daily reset, award Streak Keeper achievement at 5-day milestone, and display streak on the leaderboard and dashboard.

**Architecture:** The daily reset scheduler (`reset-scheduler.ts`) already exists and calls `runDailyReset()` → `checkAchievements("daily_reset")`. We extend `runDailyReset()` to update `streak_days` / `last_active_date` on every user before calling achievements. The `LeaderboardEntry` type gains `streak_days`. The dashboard stats endpoint gains `user_streak_days`. No new routes needed — only logic additions + type changes + UI updates.

**Tech Stack:** Bun + bun:sqlite + Hono (server), React 19 + TanStack Query + Tailwind v4 (web), shared types in `@music-player/shared`.

---

## Design Reference

**Design file:** `designs/full-design.pen`

| Token | Value |
|---|---|
| `$page-bg` | `#121212` |
| `$surface` | `#1E1E1E` |
| `$surface-elevated` | `#282828` |
| `$surface-hover` | `#333333` |
| `$green-accent` | `#1DB954` |
| `$orange-accent` | `#FF6B35` |
| `$yellow-accent` | `#F5A623` |
| `$text-primary` | `#FFFFFF` |
| `$text-secondary` | `#B3B3B3` |
| `$text-muted` | `#6A6A6A` |

**Leaderboard UserRow component** (`NnivQ`): Each row has `userRank` (JetBrains Mono 16 700), `userAvatar` (36×36 ellipse), `userName` (Inter 14 600), `userPoints` (JetBrains Mono 11), and `userBadge` (icon + label, cornerRadius 24, padding [4,10], gap 6). The badge is disabled for rows #6+. Streak flame badge uses `iconFontName: "flame"`, color `$orange-accent`.

**Dashboard stats row**: 4 stat cards (StatCard component `Y6ZVB`), using `font-mono text-[32px] font-bold` for value and `text-[13px] text-text-secondary` for label. Streak card value color: `$orange-accent`.

---

## Task 1: Add `updateStreaks()` to reset-scheduler

**Files:**
- Modify: `packages/server/src/lib/reset-scheduler.ts`
- Create: `packages/server/src/lib/reset-scheduler.test.ts`

This task adds the streak update logic that runs during each daily reset, before achievement checks.

### Step 1: Write the failing tests

```typescript
// packages/server/src/lib/reset-scheduler.test.ts
import { afterEach, beforeEach, describe, expect, it } from "bun:test";

const { default: db } = await import("./db.js");
const { updateStreaks } = await import("./reset-scheduler.js");

function seedUser(slackId: string, lastActiveDate: string | null, streakDays: number): void {
  db.prepare(
    `INSERT OR REPLACE INTO users (slack_id, display_name, last_active_date, streak_days)
     VALUES (?1, ?2, ?3, ?4)`,
  ).run(slackId, "Test User", lastActiveDate, streakDays);
}

function seedSong(addedBy: string, dateStr: string): void {
  const youtubeId = `yt-${crypto.randomUUID().slice(0, 8)}`;
  db.prepare(
    `INSERT INTO songs (youtube_url, youtube_id, title, added_by, date)
     VALUES (?1, ?2, ?3, ?4, ?5)`,
  ).run(`https://youtube.com/watch?v=${youtubeId}`, youtubeId, "Test Song", addedBy, dateStr);
}

function getUser(slackId: string): { streak_days: number; last_active_date: string | null } {
  return db
    .prepare(`SELECT streak_days, last_active_date FROM users WHERE slack_id = ?1`)
    .get(slackId) as { streak_days: number; last_active_date: string | null };
}

describe("updateStreaks", () => {
  let testDate: string;

  beforeEach(() => {
    // Use a fixed past date so we don't conflict with todayHCM()
    testDate = "2024-01-15";
  });

  it("increments streak when user submitted on the previous day", () => {
    const userId = `U-${crypto.randomUUID()}`;
    seedUser(userId, "2024-01-14", 3); // last_active_date = yesterday relative to testDate
    seedSong(userId, testDate);

    updateStreaks(testDate);

    const user = getUser(userId);
    expect(user.streak_days).toBe(4);
    expect(user.last_active_date).toBe(testDate);
  });

  it("resets streak to 1 when user had a gap (submitted today but not yesterday)", () => {
    const userId = `U-${crypto.randomUUID()}`;
    seedUser(userId, "2024-01-10", 5); // last_active_date is 5 days ago
    seedSong(userId, testDate);

    updateStreaks(testDate);

    const user = getUser(userId);
    expect(user.streak_days).toBe(1);
    expect(user.last_active_date).toBe(testDate);
  });

  it("sets streak to 1 for first-ever submission (no previous last_active_date)", () => {
    const userId = `U-${crypto.randomUUID()}`;
    seedUser(userId, null, 0);
    seedSong(userId, testDate);

    updateStreaks(testDate);

    const user = getUser(userId);
    expect(user.streak_days).toBe(1);
    expect(user.last_active_date).toBe(testDate);
  });

  it("resets streak to 0 for users who did NOT submit today", () => {
    const userId = `U-${crypto.randomUUID()}`;
    seedUser(userId, "2024-01-14", 3); // has streak but no song today

    updateStreaks(testDate);

    const user = getUser(userId);
    expect(user.streak_days).toBe(0);
    // last_active_date unchanged
    expect(user.last_active_date).toBe("2024-01-14");
  });

  it("does NOT reset streak for users who already submitted today (last_active_date === today)", () => {
    const userId = `U-${crypto.randomUUID()}`;
    seedUser(userId, testDate, 5); // already up to date
    // No song seeded for testDate — but last_active_date already matches today

    updateStreaks(testDate);

    const user = getUser(userId);
    // Already active today — streak should not be zeroed
    expect(user.streak_days).toBe(5);
  });
});
```

### Step 2: Run test to verify it fails

```bash
bun test packages/server/src/lib/reset-scheduler.test.ts
```

Expected: FAIL — `updateStreaks` is not exported from `reset-scheduler.ts`.

### Step 3: Implement `updateStreaks` in reset-scheduler.ts

Add `updateStreaks` as an exported function and call it in `runDailyReset` before `checkAchievements`.

Open `packages/server/src/lib/reset-scheduler.ts`. The full modified file:

```typescript
import { HCM_TIMEZONE } from "@music-player/shared";
import { checkAchievements } from "./achievements.js";
import { broadcastQueueReset } from "./broadcast.js";
import db from "./db.js";
import { todayHCM } from "./time.js";

// ── Streak update ─────────────────────────────────────────────────────

/**
 * For each user: if they submitted at least 1 song on `date`,
 * increment or reset streak accordingly. If they did NOT submit,
 * zero out their streak (unless they already have last_active_date === date,
 * which means this was already processed).
 *
 * @param date ISO date string in HCM timezone (e.g. "2025-02-27")
 */
export function updateStreaks(date: string): void {
  const yesterday = subtractOneDay(date);

  // Users who submitted at least one song on `date`
  const activeUsers = db
    .prepare(
      `SELECT DISTINCT added_by AS slack_id FROM songs WHERE date = ?1 AND status != 'blacklisted'`,
    )
    .all(date) as Array<{ slack_id: string }>;

  const activeSet = new Set(activeUsers.map((u) => u.slack_id));

  // Increment or reset-to-1 for active users
  for (const { slack_id } of activeUsers) {
    const row = db
      .prepare(`SELECT last_active_date FROM users WHERE slack_id = ?1`)
      .get(slack_id) as { last_active_date: string | null } | null;
    if (!row) continue;

    const newStreak = row.last_active_date === yesterday ? "streak_days + 1" : "1";
    db.prepare(
      `UPDATE users SET streak_days = ${newStreak}, last_active_date = ?1 WHERE slack_id = ?2`,
    ).run(date, slack_id);
  }

  // Zero out streak for users who did NOT submit today and whose last_active_date !== date
  db.prepare(
    `UPDATE users SET streak_days = 0
     WHERE slack_id NOT IN (SELECT DISTINCT added_by FROM songs WHERE date = ?1 AND status != 'blacklisted')
       AND (last_active_date IS NULL OR last_active_date != ?1)`,
  ).run(date);
}

// Subtract one calendar day from an ISO date string ("YYYY-MM-DD")
function subtractOneDay(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

// ── Scheduler ─────────────────────────────────────────────────────────

export function scheduleDailyReset(): void {
  const msUntilMidnight = getMsUntilMidnightHCM();
  setTimeout(() => {
    runDailyReset();
    scheduleDailyReset();
  }, msUntilMidnight);
  const hours = Math.floor(msUntilMidnight / 3_600_000);
  const mins = Math.floor((msUntilMidnight % 3_600_000) / 60_000);
  console.log(`[Reset] Next daily reset in ${hours}h ${mins}m`);
}

function getMsUntilMidnightHCM(): number {
  const now = new Date();
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: HCM_TIMEZONE,
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
    hour12: false,
  });
  const parts = formatter.formatToParts(now);
  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
  const minute = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  const second = Number(parts.find((p) => p.type === "second")?.value ?? 0);

  const msElapsedToday = (hour * 3600 + minute * 60 + second) * 1000;
  const msInDay = 24 * 60 * 60 * 1000;
  return msInDay - msElapsedToday;
}

function runDailyReset(): void {
  const today = todayHCM();

  type SnapshotRow = {
    id: number;
    youtube_id: string;
    title: string;
    thumbnail_url: string | null;
    added_by_name: string;
    vote_count: number;
    created_at: string;
  };

  const rows = db
    .prepare(
      `SELECT s.id, s.youtube_id, s.title, s.thumbnail_url,
              u.display_name AS added_by_name,
              COUNT(v.user_id) AS vote_count,
              s.created_at
       FROM songs s
       LEFT JOIN votes v ON v.song_id = s.id
       JOIN users u ON u.slack_id = s.added_by
       WHERE s.date = ?1 AND s.status = 'active'
       GROUP BY s.id
       ORDER BY vote_count DESC, s.created_at ASC`,
    )
    .all(today) as SnapshotRow[];

  db.prepare("INSERT OR REPLACE INTO history (date, snapshot) VALUES (?1, ?2)").run(
    today,
    JSON.stringify(rows),
  );

  console.log(`[Reset] Archived ${rows.length} songs for ${today}`);
  broadcastQueueReset(today);

  // Update streaks before checking achievements
  updateStreaks(today);

  checkAchievements("daily_reset");

  // Weekly reset runs on Monday (ISO weekday 1)
  const nowHCM = new Date().toLocaleDateString("en-US", {
    timeZone: HCM_TIMEZONE,
    weekday: "short",
  });
  if (nowHCM === "Mon") {
    checkAchievements("weekly_reset");
  }
}

export { runDailyReset as triggerManualReset };
```

**IMPORTANT:** The `newStreak` interpolation above uses a SQL expression string — that's valid here because the string is either the literal `"streak_days + 1"` or `"1"` (no user input). However, to avoid SQL interpolation lint errors, use two separate prepared statements instead:

```typescript
const stmtIncrementStreak = db.prepare(
  `UPDATE users SET streak_days = streak_days + 1, last_active_date = ?1 WHERE slack_id = ?2`,
);
const stmtResetStreak = db.prepare(
  `UPDATE users SET streak_days = 1, last_active_date = ?1 WHERE slack_id = ?2`,
);
const stmtZeroStreak = db.prepare(
  `UPDATE users SET streak_days = 0
   WHERE slack_id NOT IN (SELECT DISTINCT added_by FROM songs WHERE date = ?1 AND status != 'blacklisted')
     AND (last_active_date IS NULL OR last_active_date != ?1)`,
);
```

Use these prepared statements at module scope and call them inside `updateStreaks`.

### Step 4: Run tests to verify they pass

```bash
bun test packages/server/src/lib/reset-scheduler.test.ts
```

Expected: All 5 tests PASS.

### Step 5: Type-check and lint

```bash
pnpm -r typecheck && pnpm lint
```

Expected: No errors.

### Step 6: Commit

```bash
git add packages/server/src/lib/reset-scheduler.ts packages/server/src/lib/reset-scheduler.test.ts
git commit -m "feat(streaks): add updateStreaks() called at daily reset"
```

---

## Task 2: Extend `LeaderboardEntry` type and dashboard stats type

**Files:**
- Modify: `packages/shared/src/types.ts`
- Modify: `packages/shared/src/constants.ts`

Add `streak_days` to `LeaderboardEntry` and `user_streak_days` to `DashboardStats`. Add `STREAK_DISPLAY_THRESHOLD` constant.

### Step 1: No test needed — pure type change. Proceed directly.

### Step 2: Edit `packages/shared/src/types.ts`

Find `LeaderboardEntry` and add `streak_days`:

```typescript
export interface LeaderboardEntry {
  slack_id: string;
  display_name: string;
  avatar_url: string | null;
  points: number;
  rank: number;
  streak_days: number;
}
```

Find `DashboardStats` and add `user_streak_days`:

```typescript
export interface DashboardStats {
  songs_today: number;
  total_votes: number;
  user_songs_today: number;
  user_song_limit: number;
  active_users: number;
  queue_length: number;
  user_streak_days: number;
}
```

### Step 3: Edit `packages/shared/src/constants.ts`

Add after the existing achievement threshold constants:

```typescript
export const STREAK_DISPLAY_THRESHOLD = 3;
```

### Step 4: Type-check

```bash
pnpm -r typecheck
```

Expected: Type errors appear now in server routes (leaderboard SQL missing streak_days) and web (missing user_streak_days from stats). This is expected — we fix them in subsequent tasks.

### Step 5: Commit

```bash
git add packages/shared/src/types.ts packages/shared/src/constants.ts
git commit -m "feat(streaks): add streak_days to LeaderboardEntry and DashboardStats types"
```

---

## Task 3: Update leaderboard server route to include `streak_days`

**Files:**
- Modify: `packages/server/src/routes/internal.ts` (leaderboard rankings section)
- Create/modify: `packages/server/src/routes/internal.leaderboard.test.ts`

The leaderboard rankings query must return `streak_days` in each row.

### Step 1: Find the leaderboard rankings route

Search for `leaderboard` in `packages/server/src/routes/internal.ts`. The route is `POST /leaderboard/rankings`. Find the SQL query that selects leaderboard rows and add `streak_days` to the SELECT.

The query currently selects something like:
```sql
SELECT slack_id, display_name, avatar_url, points,
       RANK() OVER (ORDER BY points DESC) AS rank
FROM users
ORDER BY rank ASC
LIMIT ?1
```

Change it to:
```sql
SELECT slack_id, display_name, avatar_url, points, streak_days,
       RANK() OVER (ORDER BY points DESC) AS rank
FROM users
ORDER BY rank ASC
LIMIT ?1
```

Also update the TypeScript type annotation for the query result row to include `streak_days: number`.

### Step 2: Write a failing test

Create or open `packages/server/src/routes/internal.leaderboard.test.ts`. Add:

```typescript
import { beforeEach, describe, expect, it } from "bun:test";

const { default: app } = await import("../index.js");
const { default: db } = await import("../lib/db.js");
const SECRET = process.env.INTERNAL_API_SECRET ?? "test-secret";

function post(path: string, body: unknown) {
  return app.fetch(
    new Request(`http://localhost/internal${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-internal-secret": SECRET },
      body: JSON.stringify(body),
    }),
  );
}

function seedUser(slackId: string, points: number, streakDays: number): void {
  db.prepare(
    `INSERT OR REPLACE INTO users (slack_id, display_name, points, streak_days)
     VALUES (?1, ?2, ?3, ?4)`,
  ).run(slackId, `User ${slackId}`, points, streakDays);
}

describe("POST /internal/leaderboard/rankings — streak_days field", () => {
  let userId: string;

  beforeEach(() => {
    userId = `U-${crypto.randomUUID()}`;
    seedUser(userId, 100, 7);
  });

  it("includes streak_days in each leaderboard entry", async () => {
    const res = await post("/leaderboard/rankings", { period: "all_time" });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: boolean;
      data: { entries: Array<{ slack_id: string; streak_days: number }> };
    };
    expect(body.success).toBe(true);
    const entry = body.data.entries.find((e) => e.slack_id === userId);
    expect(entry).toBeDefined();
    expect(entry?.streak_days).toBe(7);
  });
});
```

### Step 3: Run test to verify it fails

```bash
bun test packages/server/src/routes/internal.leaderboard.test.ts
```

Expected: FAIL — either `streak_days` missing from response, or type error.

### Step 4: Apply the fix to the leaderboard route SQL and row type

Open `packages/server/src/routes/internal.ts`, find the leaderboard rankings handler, update the SQL SELECT to include `streak_days`, and update the row type annotation.

### Step 5: Run test to verify it passes

```bash
bun test packages/server/src/routes/internal.leaderboard.test.ts
```

Expected: PASS.

### Step 6: Type-check and lint

```bash
pnpm -r typecheck && pnpm lint
```

Expected: No errors in server package.

### Step 7: Commit

```bash
git add packages/server/src/routes/internal.ts packages/server/src/routes/internal.leaderboard.test.ts
git commit -m "feat(streaks): include streak_days in leaderboard rankings response"
```

---

## Task 4: Update dashboard stats endpoint to include `user_streak_days`

**Files:**
- Modify: `packages/server/src/routes/internal.ts` (dashboard stats section)
- Create: `packages/server/src/routes/internal.dashboard.test.ts`

The `POST /dashboard/stats` endpoint must include `user_streak_days` in its response when a valid session is provided.

### Step 1: Write failing test

```typescript
// packages/server/src/routes/internal.dashboard.test.ts
import { beforeEach, describe, expect, it } from "bun:test";

const { default: app } = await import("../index.js");
const { default: db } = await import("../lib/db.js");
const SECRET = process.env.INTERNAL_API_SECRET ?? "test-secret";

function post(path: string, body: unknown) {
  return app.fetch(
    new Request(`http://localhost/internal${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-internal-secret": SECRET },
      body: JSON.stringify(body),
    }),
  );
}

function seedUserWithStreak(slackId: string, streakDays: number): void {
  db.prepare(
    `INSERT OR REPLACE INTO users (slack_id, display_name, streak_days) VALUES (?1, ?2, ?3)`,
  ).run(slackId, "Test User", streakDays);
}

function seedSession(userId: string): string {
  const sessionId = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString();
  db.prepare(
    `INSERT INTO sessions (id, user_id, expires_at) VALUES (?1, ?2, ?3)`,
  ).run(sessionId, userId, expiresAt);
  return sessionId;
}

describe("POST /internal/dashboard/stats — user_streak_days", () => {
  it("returns user_streak_days=0 when no session provided", async () => {
    const res = await post("/dashboard/stats", {});
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: boolean;
      data: { user_streak_days: number };
    };
    expect(body.success).toBe(true);
    expect(body.data.user_streak_days).toBe(0);
  });

  it("returns user_streak_days for authenticated user", async () => {
    const userId = `U-${crypto.randomUUID()}`;
    seedUserWithStreak(userId, 5);
    const sessionId = seedSession(userId);

    const res = await post("/dashboard/stats", { session_id: sessionId });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: boolean;
      data: { user_streak_days: number };
    };
    expect(body.success).toBe(true);
    expect(body.data.user_streak_days).toBe(5);
  });
});
```

### Step 2: Run test to verify it fails

```bash
bun test packages/server/src/routes/internal.dashboard.test.ts
```

Expected: FAIL — `user_streak_days` not in response.

### Step 3: Update the dashboard stats handler

In `packages/server/src/routes/internal.ts`, find the `POST /dashboard/stats` handler. After the existing user lookup block, add a streak query:

```typescript
const userStreakRow = userId
  ? (db
      .prepare(`SELECT streak_days FROM users WHERE slack_id = ?1`)
      .get(userId) as { streak_days: number } | null)
  : null;

const stats: DashboardStats = {
  songs_today: songsRow.count,
  total_votes: votesRow.count,
  user_songs_today: userSongsRow.count,
  user_song_limit: DAILY_SONG_LIMIT,
  active_users: activeUsersRow.count,
  queue_length: songsRow.count,
  user_streak_days: userStreakRow?.streak_days ?? 0,
};
```

### Step 4: Run test to verify it passes

```bash
bun test packages/server/src/routes/internal.dashboard.test.ts
```

Expected: PASS.

### Step 5: Type-check and lint

```bash
pnpm -r typecheck && pnpm lint
```

Expected: No errors.

### Step 6: Commit

```bash
git add packages/server/src/routes/internal.ts packages/server/src/routes/internal.dashboard.test.ts
git commit -m "feat(streaks): add user_streak_days to dashboard stats response"
```

---

## Task 5: Update leaderboard UI — flame icon + streak badge

**Files:**
- Modify: `packages/web/src/routes/_app/leaderboard.tsx`

The leaderboard page already exists as a stub. This task builds the full leaderboard UI. The streak display rules:
- Show flame icon + streak count next to user name if `streak_days >= STREAK_DISPLAY_THRESHOLD` (3)
- Streak Keeper badge shown when `streak_keeper` achievement is earned (handled by existing badge logic)

**Design reference:** UserRow component (`NnivQ`) — rank in JetBrains Mono 16 700, avatar 36×36 ellipse, name Inter 14 600, points JetBrains Mono 11, badge cornerRadius 24 padding [4,10] gap 6. For streak: badge uses flame icon (`lucide` `flame`), color `$orange-accent` (#FF6B35).

### Step 1: No server-side test needed here. Read the existing leaderboard.tsx to understand current structure.

### Step 2: Check what server functions exist for leaderboard

Look in `packages/web/src/lib/` for a leaderboard server function (e.g., `leaderboard.ts`). If it doesn't exist, create it following the same pattern as `packages/web/src/lib/playlist.ts`:

```typescript
// packages/web/src/lib/leaderboard.ts
import type { AchievementCount, LeaderboardEntry } from "@music-player/shared";
import { createServerFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";
import { forwardToServer } from "./internal-api.js";

export type LeaderboardPeriod = "weekly" | "monthly" | "all_time";

export const fetchLeaderboard = createServerFn({ method: "POST" })
  .validator((data: unknown) => data as { period: LeaderboardPeriod })
  .handler(async ({ data }): Promise<{ entries: LeaderboardEntry[] }> => {
    return forwardToServer<{ entries: LeaderboardEntry[] }>("/leaderboard/rankings", {
      period: data.period,
    });
  });

export const fetchMyAchievements = createServerFn({ method: "POST" }).handler(
  async (): Promise<{ counts: AchievementCount[] }> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) return { counts: [] };
    return forwardToServer<{ counts: AchievementCount[] }>("/leaderboard/my-achievements", {
      session_id: sessionId,
    });
  },
);
```

**Note:** Check whether these server functions already exist before creating them. If `packages/web/src/lib/leaderboard.ts` already exists, read it first and only add what's missing.

### Step 3: Implement the full leaderboard page

Replace the stub in `packages/web/src/routes/_app/leaderboard.tsx` with the full implementation. Key design requirements from the `.pen` file:

- **Tabs**: "This Week" | "This Month" | "All Time" — active tab uses `bg-green-accent text-[#121212]`, inactive tab uses `text-text-secondary`
- **Rank panel** (`$surface`, cornerRadius 12, padding 24, gap 12 between title and list): title "Top Voters" Inter 18 700
- **UserRow** (padding [10,16], gap 12, cornerRadius 8 for #2+; cornerRadius 10 for #1 with `bg-surface-elevated`):
  - Rank: `font-mono text-[16px] font-bold`, `text-green-accent` for #1, `text-text-secondary` for others
  - Avatar: 36×36 rounded-full, `bg-surface-hover` placeholder
  - Name: Inter 14 600 `text-text-primary`
  - Points: JetBrains Mono 11 `text-text-secondary`
  - **Streak badge** (if `streak_days >= 3`): flame icon + `${streak_days}d` label, `text-orange-accent`, `bg-surface-elevated`, cornerRadius 24, padding `px-2.5 py-1`
  - **Achievement badge** (if user has badge label): icon + label, `text-yellow-accent` or per-achievement color, `bg-surface-elevated`, cornerRadius 24, padding `px-2.5 py-1`

```typescript
// packages/web/src/routes/_app/leaderboard.tsx
import type { LeaderboardEntry } from "@music-player/shared";
import { STREAK_DISPLAY_THRESHOLD } from "@music-player/shared";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Flame } from "lucide-react";
import { useState } from "react";
import type { ReactNode } from "react";
import { fetchLeaderboard } from "../../lib/leaderboard.js";
import type { LeaderboardPeriod } from "../../lib/leaderboard.js";
import { PagePending } from "../_app.js";

export const Route = createFileRoute("/_app/leaderboard")({
  pendingComponent: PagePending,
  loader: () => fetchLeaderboard({ data: { period: "weekly" } }),
  component: LeaderboardPage,
});

const PERIOD_LABELS: Record<LeaderboardPeriod, string> = {
  weekly: "This Week",
  monthly: "This Month",
  all_time: "All Time",
};

const PERIODS: LeaderboardPeriod[] = ["weekly", "monthly", "all_time"];

function LeaderboardPage(): ReactNode {
  const [period, setPeriod] = useState<LeaderboardPeriod>("weekly");

  const { data } = useSuspenseQuery({
    queryKey: ["leaderboard", period],
    queryFn: () => fetchLeaderboard({ data: { period } }),
  });

  const entries = data?.entries ?? [];

  return (
    <>
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex flex-col gap-1">
          <h1 className="font-jakarta text-[28px] font-bold text-text-primary">Leaderboard</h1>
          <p className="text-[13px] text-text-secondary">
            Top voters and music champions this week
          </p>
        </div>

        {/* Period tabs */}
        <div className="flex gap-1 rounded-xl bg-surface p-1">
          {PERIODS.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPeriod(p)}
              className={[
                "rounded-lg px-4 py-2 text-[12px] font-semibold transition-colors",
                period === p
                  ? "bg-green-accent text-[#121212]"
                  : "text-text-secondary hover:text-text-primary",
              ].join(" ")}
            >
              {PERIOD_LABELS[p]}
            </button>
          ))}
        </div>
      </div>

      {/* Content */}
      <div className="flex flex-1 gap-6 overflow-hidden">
        {/* Rankings panel */}
        <div className="flex flex-1 flex-col gap-3 overflow-y-auto rounded-xl bg-surface p-6">
          <span className="font-jakarta text-[18px] font-bold text-text-primary">Top Voters</span>
          <div className="flex flex-col gap-1.5">
            {entries.map((entry) => (
              <UserRow key={entry.slack_id} entry={entry} />
            ))}
            {entries.length === 0 && (
              <p className="py-8 text-center text-sm text-text-muted">No entries yet.</p>
            )}
          </div>
        </div>
      </div>
    </>
  );
}

// ── User Row ──────────────────────────────────────────────────────────

interface UserRowProps {
  entry: LeaderboardEntry;
}

function UserRow({ entry }: UserRowProps): ReactNode {
  const isFirst = entry.rank === 1;
  const rankColor = isFirst ? "text-green-accent" : "text-text-secondary";

  return (
    <div
      className={[
        "flex items-center gap-3 px-4 py-2.5",
        isFirst ? "rounded-[10px] bg-surface-elevated" : "rounded-lg",
      ].join(" ")}
    >
      {/* Rank */}
      <span className={`w-8 shrink-0 font-mono text-[16px] font-bold ${rankColor}`}>
        #{entry.rank}
      </span>

      {/* Avatar */}
      <div className="h-9 w-9 shrink-0 overflow-hidden rounded-full bg-surface-hover">
        {entry.avatar_url && (
          <img
            src={entry.avatar_url}
            alt={entry.display_name}
            className="h-full w-full object-cover"
          />
        )}
      </div>

      {/* Name + points */}
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-[14px] font-semibold text-text-primary">
          {entry.display_name}
        </span>
        <span className="font-mono text-[11px] text-text-secondary">{entry.points} pts</span>
      </div>

      {/* Streak badge */}
      {entry.streak_days >= STREAK_DISPLAY_THRESHOLD && (
        <div className="flex items-center gap-1.5 rounded-full bg-surface-elevated px-2.5 py-1">
          <Flame size={12} className="text-orange-accent" strokeWidth={2} />
          <span className="text-[11px] font-semibold text-orange-accent">
            {entry.streak_days}d
          </span>
        </div>
      )}
    </div>
  );
}
```

### Step 4: Type-check and lint

```bash
pnpm -r typecheck && pnpm lint
```

Expected: No errors.

### Step 5: Commit

```bash
git add packages/web/src/routes/_app/leaderboard.tsx packages/web/src/lib/leaderboard.ts
git commit -m "feat(streaks): show flame streak badge on leaderboard for users with streak >= 3"
```

---

## Task 6: Update dashboard stats UI — streak stat card

**Files:**
- Modify: `packages/web/src/routes/_app/index.tsx`

Add a fifth stat card showing the current user's streak. The design's stat card (`Y6ZVB` component) uses `font-mono text-[32px] font-bold` for the value and `text-[13px] text-text-secondary` for the label. Streak card value color: `text-orange-accent`. Label: "My Streak". Value: `${user_streak_days}d` (e.g., "5d").

**Note:** The current dashboard has `grid-cols-4`. With 5 cards it should become `grid-cols-5`. If `user_streak_days` is 0, show `—` as the value and omit the "d" suffix.

### Step 1: Read the current dashboard component

Read `packages/web/src/routes/_app/index.tsx` to find:
1. The `StatsRow` component
2. How `DashboardStats` is consumed
3. The `StatCard` props interface

### Step 2: Update `StatsRow` to accept and display streak

The `fetchDashboardStats()` server function in `packages/web/src/lib/playlist.ts` already forwards to `/dashboard/stats` — no server-function change needed since the type was updated in Task 2.

In `index.tsx`, update `StatsRow`:

```typescript
function StatsRow({ stats }: StatsRowProps): ReactNode {
  const userLimit = stats?.user_song_limit ?? DAILY_SONG_LIMIT;
  const streak = stats?.user_streak_days ?? 0;

  return (
    <div className="grid grid-cols-5 gap-4">
      <StatCard
        label="Songs Today"
        value={String(stats?.songs_today ?? 0)}
        valueColor="text-green-accent"
      />
      <StatCard
        label="Total Votes"
        value={String(stats?.total_votes ?? 0)}
        valueColor="text-text-primary"
      />
      <StatCard
        label="Daily Quota"
        value={`${stats?.user_songs_today ?? 0}/${userLimit}`}
        valueColor="text-orange-accent"
      />
      <StatCard
        label="Active Users"
        value={String(stats?.active_users ?? 0)}
        valueColor="text-yellow-accent"
      />
      <StatCard
        label="My Streak"
        value={streak > 0 ? `${streak}d` : "—"}
        valueColor="text-orange-accent"
      />
    </div>
  );
}
```

### Step 3: Type-check and lint

```bash
pnpm -r typecheck && pnpm lint
```

Expected: No errors.

### Step 4: Commit

```bash
git add packages/web/src/routes/_app/index.tsx
git commit -m "feat(streaks): add My Streak stat card to dashboard"
```

---

## Task 7: Run full test suite and typecheck

**Files:** None (verification only)

### Step 1: Run all server tests

```bash
bun test packages/server/src
```

Expected: All tests pass, no regressions.

### Step 2: Run full typecheck

```bash
pnpm -r typecheck
```

Expected: No errors in any package.

### Step 3: Run lint

```bash
pnpm -r lint
```

Expected: No errors.

### Step 4: Final commit if any lint fixes were auto-applied

```bash
git add -p  # review any changes
git commit -m "chore: lint fixes for streaks implementation"
```

---

## Acceptance Criteria Checklist

- [ ] `updateStreaks()` increments streak when user submits on consecutive days
- [ ] `updateStreaks()` resets streak to 1 when user submits after a gap
- [ ] `updateStreaks()` zeros streak for users who did NOT submit today
- [ ] `updateStreaks()` is called in `runDailyReset()` before `checkAchievements`
- [ ] Streak Keeper achievement still awarded at 5-day streak (no change needed — `checkStreakKeeper` reads `streak_days` from DB which `updateStreaks` sets)
- [ ] `users.streak_days` correctly updated at midnight reset
- [ ] `LeaderboardEntry.streak_days` populated in leaderboard response
- [ ] Flame icon + streak count shown on leaderboard rows for users with `streak_days >= 3`
- [ ] `user_streak_days` returned in dashboard stats response
- [ ] "My Streak" stat card shown on dashboard
- [ ] `pnpm -r typecheck` passes
- [ ] All server tests pass
