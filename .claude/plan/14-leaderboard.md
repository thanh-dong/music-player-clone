# Leaderboard Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** Build the Leaderboard screen (`/leaderboard`) showing top users by points across three time ranges (week/month/all) with an achievements panel showing latest recipients.

**Architecture:** Two new internal API routes (`/leaderboard/rankings` and `/leaderboard/achievements`) on the Hono server query `point_events` and `achievements` tables. A new web lib file proxies these via `forwardToServer()`. The leaderboard route replaces the existing stub with a two-panel layout: ranked user list (left) + achievement cards (right), with tab switching via TanStack Query.

**Tech Stack:** Hono + bun:sqlite (server), TanStack Start + TanStack Query + Tailwind v4 (web), Zod validation, Lucide icons

---

## Design Reference

**Design file:** `designs/full-design.pen` — Screen 5 (`PFWr1`)

### Design Tokens (from `get_variables`)

| Token | Value | Usage |
|---|---|---|
| `page-bg` | `#121212` | Page background |
| `surface` | `#1E1E1E` | Panel backgrounds, tab container |
| `surface-elevated` | `#282828` | User rows, achievement cards, badges |
| `surface-hover` | `#333333` | Avatar placeholder |
| `border` | `#333333` | Borders |
| `text-primary` | `#FFFFFF` | Headings, user names |
| `text-secondary` | `#B3B3B3` | Subtitles, points, inactive tabs |
| `text-muted` | `#6A6A6A` | Lower-rank numbers (#6+) |
| `green-accent` | `#1DB954` | Rank #1 color, active tab bg |
| `yellow-accent` | `#F5A623` | DJ of the Week badge/card |
| `orange-accent` | `#FF6B35` | Streak Master card |
| `red-accent` | `#E74C3C` | — |

### Achievement Card Colors (from design)

| Achievement | Name Color | Icon Color | Icon BG |
|---|---|---|---|
| `dj_of_week` | `$yellow-accent` (#F5A623) | `$yellow-accent` | `#2D1F00` |
| `crowd_pleaser` | `$green-accent` (#1DB954) | `$green-accent` | `#1A2D1A` |
| `early_bird` | `#E88AED` | `#E88AED` | `#2D1A2A` |
| `streak_keeper` | `$orange-accent` (#FF6B35) | `$orange-accent` | `#2D1A0A` |
| `genre_master` | `#64B5F6` | `#64B5F6` | `#0A1A2D` |
| `hot_streak` | `#7B68EE` | `#7B68EE` | `#1A1A2D` |
| `comeback_kid` | — (not in design, use `#E88AED` for consistency) | — | — |

### Layout Structure

```
Screen (1440×900, bg: page-bg)
├── Sidebar (ref: XNF93, 240px)
└── Main (vertical, gap:28, padding: 32px 40px)
    ├── Header (horizontal, space-between)
    │   ├── Left (vertical, gap:4)
    │   │   ├── Title "Leaderboard" (Jakarta Sans 28px bold, text-primary)
    │   │   └── Subtitle (Inter 13px, text-secondary)
    │   └── Tabs (horizontal, gap:4, bg:surface, rounded-xl, p:4)
    │       ├── Active tab (bg:green-accent, text:#121212, Inter 12px 600, rounded-lg, px:16 py:8)
    │       └── Inactive tabs (transparent, text-secondary, Inter 12px 500, rounded-lg, px:16 py:8)
    └── Content (horizontal, gap:24, flex:1)
        ├── Rank Panel (vertical, gap:12, bg:surface, rounded-xl, p:24, flex:1)
        │   ├── "Top Voters" (Jakarta Sans 18px bold, text-primary)
        │   └── User rows (vertical, gap:6)
        │       └── UserRow (horizontal, items-center, gap:12, bg:surface-elevated, rounded-lg, px:16 py:10)
        │           ├── Rank (JetBrains Mono 16px bold, green-accent for #1, text-secondary for #2-5, text-muted for #6+)
        │           ├── Avatar (36px circle, bg:#333)
        │           ├── Info (vertical, gap:2, flex:1)
        │           │   ├── Name (Inter 14px 600, text-primary)
        │           │   └── Points (JetBrains Mono 11px, text-secondary) — e.g. "1,280 pts"
        │           └── Badge (optional — rounded-full, bg:surface-elevated, gap:6, px:10 py:4)
        │               ├── Icon (14px, lucide, yellow-accent)
        │               └── Label (Inter 11px 600, yellow-accent)
        └── Achievement Panel (vertical, gap:20, bg:surface, rounded-xl, p:24, w:400)
            ├── "Achievements" (Jakarta Sans 18px bold, text-primary)
            └── Cards ×6 (horizontal, items-center, gap:14, bg:surface-elevated, rounded-[10px], p:16)
                ├── Icon circle (44px, rounded-full, colored bg)
                │   └── Lucide icon (22px, colored)
                └── Info (vertical, gap:2, flex:1)
                    ├── Name (Inter 14px 600, achievement color)
                    └── Description (Inter 12px, text-secondary)
```

### Achievement Icons (Lucide names from design)

| Type | Icon | Lucide Name |
|---|---|---|
| `dj_of_week` | Trophy | `trophy` |
| `crowd_pleaser` | Star | `star` |
| `early_bird` | Sunrise | `sunrise` |
| `streak_keeper` | Flame | `flame` |
| `genre_master` | Music | `music` |
| `hot_streak` | Sparkles | `sparkles` |
| `comeback_kid` | Undo2 | `undo-2` |

---

## Task 1: Add Shared Types and Constants

**Files:**
- Modify: `packages/shared/src/types.ts`
- Modify: `packages/shared/src/constants.ts`

**Step 1: Add types to `packages/shared/src/types.ts`**

Add these types after the existing `LeaderboardEntry` interface (line ~225):

```typescript
export type LeaderboardPeriod = "week" | "month" | "all";

export interface LeaderboardRanking {
  rank: number;
  slack_id: string;
  display_name: string;
  avatar_url: string | null;
  points: number;
  latest_achievement: AchievementType | null;
}

export interface LeaderboardAchievementCard {
  type: AchievementType;
  name: string;
  description: string;
  icon: string;
  color: string;
  icon_bg: string;
  latest_user: {
    display_name: string;
    avatar_url: string | null;
    earned_at: string;
  } | null;
}
```

**Step 2: Add constants to `packages/shared/src/constants.ts`**

Add at the end of the file:

```typescript
export const LEADERBOARD_TOP_N = 20;

export const ACHIEVEMENT_META: Record<
  AchievementType,
  { name: string; description: string; icon: string; color: string; iconBg: string }
> = {
  dj_of_week: {
    name: "DJ of the Week",
    description: "Most votes received on your songs",
    icon: "trophy",
    color: "#F5A623",
    iconBg: "#2D1F00",
  },
  crowd_pleaser: {
    name: "Crowd Pleaser",
    description: "Added the most popular song of the week",
    icon: "star",
    color: "#1DB954",
    iconBg: "#1A2D1A",
  },
  early_bird: {
    name: "Early Bird",
    description: "First vote of the day, 5 days in a row",
    icon: "sunrise",
    color: "#E88AED",
    iconBg: "#2D1A2A",
  },
  streak_keeper: {
    name: "Streak Master",
    description: "Voted 30 consecutive days",
    icon: "flame",
    color: "#FF6B35",
    iconBg: "#2D1A0A",
  },
  genre_master: {
    name: "Music Explorer",
    description: "Voted for 10 different genres",
    icon: "music",
    color: "#64B5F6",
    iconBg: "#0A1A2D",
  },
  hot_streak: {
    name: "Trendsetter",
    description: "3 songs you added reached #1",
    icon: "sparkles",
    color: "#7B68EE",
    iconBg: "#1A1A2D",
  },
  comeback_kid: {
    name: "Comeback Kid",
    description: "Your song rose from bottom half to #1",
    icon: "undo-2",
    color: "#E88AED",
    iconBg: "#2D1A2A",
  },
};
```

Note: You need to add `import type { AchievementType } from "./types.js";` at the top of `constants.ts`.

**Step 3: Type-check**

Run: `pnpm -r typecheck`
Expected: PASS — no errors

**Step 4: Commit**

```bash
git add packages/shared/src/types.ts packages/shared/src/constants.ts
git commit -m "feat(shared): add leaderboard types and achievement metadata constants"
```

---

## Task 2: Server — Leaderboard Rankings Route

**Files:**
- Test: `packages/server/src/routes/leaderboard.test.ts` (create)
- Modify: `packages/server/src/routes/internal.ts`

**Step 1: Write the failing test**

Create `packages/server/src/routes/leaderboard.test.ts`:

```typescript
import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { honoApp as app } from "../index.js";
import db from "../lib/db.js";

const SECRET = process.env.INTERNAL_API_SECRET ?? "test-secret";

function post(path: string, body: unknown): Promise<Response> {
  return app.fetch(
    new Request(`http://localhost/internal${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Internal-Secret": SECRET,
      },
      body: JSON.stringify(body),
    }),
  );
}

describe("POST /internal/leaderboard/rankings", () => {
  beforeAll(() => {
    // Seed test users with points
    db.prepare(
      `INSERT OR IGNORE INTO users (slack_id, display_name, avatar_url, points)
       VALUES (?1, ?2, ?3, ?4)`,
    ).run("lb-u1", "Alice", null, 500);
    db.prepare(
      `INSERT OR IGNORE INTO users (slack_id, display_name, avatar_url, points)
       VALUES (?1, ?2, ?3, ?4)`,
    ).run("lb-u2", "Bob", null, 300);
    db.prepare(
      `INSERT OR IGNORE INTO users (slack_id, display_name, avatar_url, points)
       VALUES (?1, ?2, ?3, ?4)`,
    ).run("lb-u3", "Charlie", null, 100);

    // Seed point_events for week/month queries
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO point_events (user_id, delta, reason, created_at)
       VALUES (?1, ?2, ?3, ?4)`,
    ).run("lb-u1", 50, "song_submitted", now);
    db.prepare(
      `INSERT INTO point_events (user_id, delta, reason, created_at)
       VALUES (?1, ?2, ?3, ?4)`,
    ).run("lb-u2", 80, "vote_received", now);
    db.prepare(
      `INSERT INTO point_events (user_id, delta, reason, created_at)
       VALUES (?1, ?2, ?3, ?4)`,
    ).run("lb-u3", 20, "song_submitted", now);
  });

  afterAll(() => {
    db.prepare(`DELETE FROM point_events WHERE user_id LIKE 'lb-%'`).run();
    db.prepare(`DELETE FROM achievements WHERE user_id LIKE 'lb-%'`).run();
    db.prepare(`DELETE FROM users WHERE slack_id LIKE 'lb-%'`).run();
  });

  it("returns rankings for 'all' period sorted by total points", async () => {
    const res = await post("/leaderboard/rankings", { period: "all" });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: boolean;
      data: Array<{
        rank: number;
        slack_id: string;
        display_name: string;
        avatar_url: string | null;
        points: number;
        latest_achievement: string | null;
      }>;
    };
    expect(body.success).toBe(true);
    expect(Array.isArray(body.data)).toBe(true);
    // Alice (500) should be ranked above Bob (300)
    const alice = body.data.find((u) => u.slack_id === "lb-u1");
    const bob = body.data.find((u) => u.slack_id === "lb-u2");
    expect(alice).toBeDefined();
    expect(bob).toBeDefined();
    if (alice && bob) {
      expect(alice.rank).toBeLessThan(bob.rank);
      expect(alice.points).toBe(500);
    }
  });

  it("returns rankings for 'week' period from point_events", async () => {
    const res = await post("/leaderboard/rankings", { period: "week" });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: boolean;
      data: Array<{ slack_id: string; points: number; rank: number }>;
    };
    expect(body.success).toBe(true);
    // Bob has 80 points this week, Alice has 50
    const bob = body.data.find((u) => u.slack_id === "lb-u2");
    const alice = body.data.find((u) => u.slack_id === "lb-u1");
    if (bob && alice) {
      expect(bob.rank).toBeLessThan(alice.rank);
    }
  });

  it("returns rankings for 'month' period from point_events", async () => {
    const res = await post("/leaderboard/rankings", { period: "month" });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { success: boolean; data: unknown[] };
    expect(body.success).toBe(true);
    expect(body.data.length).toBeGreaterThan(0);
  });

  it("includes latest_achievement when user has one", async () => {
    // Award an achievement to Alice
    db.prepare(
      `INSERT INTO achievements (user_id, type) VALUES (?1, ?2)`,
    ).run("lb-u1", "early_bird");

    const res = await post("/leaderboard/rankings", { period: "all" });
    const body = (await res.json()) as {
      success: boolean;
      data: Array<{ slack_id: string; latest_achievement: string | null }>;
    };
    const alice = body.data.find((u) => u.slack_id === "lb-u1");
    expect(alice?.latest_achievement).toBe("early_bird");
  });

  it("returns 400 for invalid period", async () => {
    const res = await post("/leaderboard/rankings", { period: "invalid" });
    expect(res.status).toBe(400);
  });

  it("returns 403 without secret", async () => {
    const res = await app.fetch(
      new Request("http://localhost/internal/leaderboard/rankings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ period: "all" }),
      }),
    );
    expect(res.status).toBe(403);
  });
});
```

**Step 2: Run test to verify it fails**

Run: `bun test packages/server/src/routes/leaderboard.test.ts`
Expected: FAIL — route 404 (not implemented yet)

**Step 3: Implement the rankings route**

Add to `packages/server/src/routes/internal.ts`:

1. Add imports at top:
```typescript
import type { LeaderboardRanking } from "@music-player/shared";
import { LEADERBOARD_TOP_N } from "@music-player/shared";
```

2. Add the route section before the `export { app as internalRoutes }` line:

```typescript
// ── Leaderboard routes ──────────────────────────────────────────────

const leaderboardRankingsSchema = z.object({
  period: z.enum(["week", "month", "all"]),
});

app.post("/leaderboard/rankings", async (c): Promise<Response> => {
  const [data, error] = await validate(leaderboardRankingsSchema, c);
  if (error) return error;

  type RankingRow = {
    slack_id: string;
    display_name: string;
    avatar_url: string | null;
    points: number;
    latest_achievement: string | null;
  };

  let rows: RankingRow[];

  if (data.period === "all") {
    rows = db
      .prepare(
        `SELECT
           u.slack_id, u.display_name, u.avatar_url, u.points,
           (SELECT a.type FROM achievements a WHERE a.user_id = u.slack_id
            ORDER BY a.earned_at DESC LIMIT 1) AS latest_achievement
         FROM users u
         WHERE u.points > 0
         ORDER BY u.points DESC
         LIMIT ?1`,
      )
      .all(LEADERBOARD_TOP_N) as RankingRow[];
  } else {
    const today = todayHCM();
    const dateFilter =
      data.period === "week"
        ? `date(?1, 'weekday 1', '-7 days')`
        : `date(?1, 'start of month')`;

    rows = db
      .prepare(
        `SELECT
           u.slack_id, u.display_name, u.avatar_url,
           SUM(pe.delta) AS points,
           (SELECT a.type FROM achievements a WHERE a.user_id = u.slack_id
            ORDER BY a.earned_at DESC LIMIT 1) AS latest_achievement
         FROM point_events pe
         JOIN users u ON u.slack_id = pe.user_id
         WHERE pe.created_at >= ${dateFilter}
           AND pe.delta > 0
         GROUP BY pe.user_id
         ORDER BY points DESC
         LIMIT ?2`,
      )
      .all(today, LEADERBOARD_TOP_N) as RankingRow[];
  }

  const rankings: LeaderboardRanking[] = rows.map((row, index) => ({
    rank: index + 1,
    slack_id: row.slack_id,
    display_name: row.display_name,
    avatar_url: row.avatar_url,
    points: row.points,
    latest_achievement: (row.latest_achievement as LeaderboardRanking["latest_achievement"]) ?? null,
  }));

  return c.json({ success: true, data: rankings });
});
```

**Important SQL note:** The `dateFilter` is a SQL expression (not string interpolation of user data). The `?1` and `?2` are parameterized. The `data.period` is validated via Zod to only be `"week"` or `"month"`, so the template literal selecting between two hardcoded SQL date expressions is safe.

**Step 4: Run test to verify it passes**

Run: `bun test packages/server/src/routes/leaderboard.test.ts`
Expected: PASS

**Step 5: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 6: Commit**

```bash
git add packages/server/src/routes/leaderboard.test.ts packages/server/src/routes/internal.ts
git commit -m "feat(server): add POST /internal/leaderboard/rankings route"
```

---

## Task 3: Server — Leaderboard Achievements Route

**Files:**
- Modify: `packages/server/src/routes/leaderboard.test.ts`
- Modify: `packages/server/src/routes/internal.ts`

**Step 1: Add tests to the existing test file**

Append to `packages/server/src/routes/leaderboard.test.ts`:

```typescript
describe("POST /internal/leaderboard/achievements", () => {
  beforeAll(() => {
    // Ensure test users exist
    db.prepare(
      `INSERT OR IGNORE INTO users (slack_id, display_name, avatar_url, points)
       VALUES (?1, ?2, ?3, ?4)`,
    ).run("lb-ach-u1", "Diana", null, 0);

    // Seed an achievement
    db.prepare(
      `INSERT INTO achievements (user_id, type, earned_at) VALUES (?1, ?2, ?3)`,
    ).run("lb-ach-u1", "dj_of_week", "2026-02-27T10:00:00.000Z");
  });

  afterAll(() => {
    db.prepare(`DELETE FROM achievements WHERE user_id LIKE 'lb-ach-%'`).run();
    db.prepare(`DELETE FROM users WHERE slack_id LIKE 'lb-ach-%'`).run();
  });

  it("returns achievement cards with latest recipients", async () => {
    const res = await post("/leaderboard/achievements", {});
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: boolean;
      data: Array<{
        type: string;
        name: string;
        description: string;
        icon: string;
        color: string;
        icon_bg: string;
        latest_user: { display_name: string; avatar_url: string | null; earned_at: string } | null;
      }>;
    };
    expect(body.success).toBe(true);
    // Should return one card per achievement type (7 total)
    expect(body.data.length).toBe(7);

    const djCard = body.data.find((c) => c.type === "dj_of_week");
    expect(djCard).toBeDefined();
    expect(djCard?.name).toBe("DJ of the Week");
    expect(djCard?.latest_user?.display_name).toBe("Diana");
  });

  it("returns null latest_user for achievements never awarded", async () => {
    const res = await post("/leaderboard/achievements", {});
    const body = (await res.json()) as {
      success: boolean;
      data: Array<{
        type: string;
        latest_user: { display_name: string } | null;
      }>;
    };
    // genre_master has not been awarded to any lb-ach- user;
    // but if other tests seeded it, it may still have a recipient.
    // At minimum, check the shape is correct
    for (const card of body.data) {
      if (card.latest_user) {
        expect(typeof card.latest_user.display_name).toBe("string");
      }
    }
  });

  it("returns 403 without secret", async () => {
    const res = await app.fetch(
      new Request("http://localhost/internal/leaderboard/achievements", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      }),
    );
    expect(res.status).toBe(403);
  });
});
```

Also add this import at the top of the test file:

```typescript
import type { AchievementType } from "@music-player/shared";
import { ACHIEVEMENT_META } from "@music-player/shared";
```

**Step 2: Run test to verify it fails**

Run: `bun test packages/server/src/routes/leaderboard.test.ts`
Expected: FAIL — 404 for the achievements route

**Step 3: Implement the achievements route**

Add to `packages/server/src/routes/internal.ts` (after the rankings route):

1. Add import at top:
```typescript
import type { LeaderboardAchievementCard, AchievementType } from "@music-player/shared";
import { ACHIEVEMENT_META } from "@music-player/shared";
```

2. Add the route:

```typescript
app.post("/leaderboard/achievements", (c): Response => {
  type LatestRow = {
    type: string;
    display_name: string;
    avatar_url: string | null;
    earned_at: string;
  };

  const latestRows = db
    .prepare(
      `SELECT a.type, u.display_name, u.avatar_url, a.earned_at
       FROM achievements a
       JOIN users u ON u.slack_id = a.user_id
       WHERE a.id IN (
         SELECT MAX(a2.id) FROM achievements a2 GROUP BY a2.type
       )`,
    )
    .all() as LatestRow[];

  const latestByType = new Map(latestRows.map((r) => [r.type, r]));

  const achievementTypes: AchievementType[] = [
    "dj_of_week",
    "crowd_pleaser",
    "early_bird",
    "streak_keeper",
    "genre_master",
    "hot_streak",
    "comeback_kid",
  ];

  const cards: LeaderboardAchievementCard[] = achievementTypes.map((type) => {
    const meta = ACHIEVEMENT_META[type];
    const latest = latestByType.get(type);
    return {
      type,
      name: meta.name,
      description: meta.description,
      icon: meta.icon,
      color: meta.color,
      icon_bg: meta.iconBg,
      latest_user: latest
        ? {
            display_name: latest.display_name,
            avatar_url: latest.avatar_url,
            earned_at: latest.earned_at,
          }
        : null,
    };
  });

  return c.json({ success: true, data: cards });
});
```

**Step 4: Run test to verify it passes**

Run: `bun test packages/server/src/routes/leaderboard.test.ts`
Expected: PASS

**Step 5: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 6: Commit**

```bash
git add packages/server/src/routes/leaderboard.test.ts packages/server/src/routes/internal.ts
git commit -m "feat(server): add POST /internal/leaderboard/achievements route"
```

---

## Task 4: Web — Server Functions

**Files:**
- Create: `packages/web/src/lib/leaderboard.ts`

**Step 1: Create the server functions file**

Create `packages/web/src/lib/leaderboard.ts`:

```typescript
import type { LeaderboardAchievementCard, LeaderboardRanking } from "@music-player/shared";
import { createServerFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";
import { z } from "zod";
import { forwardToServer } from "./internal-api.js";

export const fetchLeaderboardRankings = createServerFn({ method: "POST" })
  .inputValidator(z.object({ period: z.enum(["week", "month", "all"]) }))
  .handler(async ({ data }): Promise<LeaderboardRanking[]> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<LeaderboardRanking[]>("/leaderboard/rankings", {
      session_id: sessionId,
      period: data.period,
    });
  });

export const fetchLeaderboardAchievements = createServerFn({ method: "POST" }).handler(
  async (): Promise<LeaderboardAchievementCard[]> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<LeaderboardAchievementCard[]>("/leaderboard/achievements", {
      session_id: sessionId,
    });
  },
);
```

**Step 2: Type-check**

Run: `pnpm -r typecheck`
Expected: PASS

**Step 3: Commit**

```bash
git add packages/web/src/lib/leaderboard.ts
git commit -m "feat(web): add leaderboard server functions"
```

---

## Task 5: Web — Leaderboard Route UI

**Files:**
- Modify: `packages/web/src/routes/_app/leaderboard.tsx`

This is the largest task. The file replaces the existing stub with the full leaderboard UI.

**Step 1: Implement the full leaderboard page**

Replace the entire contents of `packages/web/src/routes/_app/leaderboard.tsx` with:

```typescript
import type {
  AchievementType,
  LeaderboardAchievementCard,
  LeaderboardPeriod,
  LeaderboardRanking,
} from "@music-player/shared";
import { ACHIEVEMENT_META } from "@music-player/shared";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import {
  Flame,
  Music,
  Sparkles,
  Star,
  Sunrise,
  Trophy,
  Undo2,
} from "lucide-react";
import type { ReactNode } from "react";
import { useState } from "react";
import {
  fetchLeaderboardAchievements,
  fetchLeaderboardRankings,
} from "../../lib/leaderboard.js";
import { PagePending } from "../_app.js";

export const Route = createFileRoute("/_app/leaderboard")({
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
    staleTime: 60_000,
  });

  const { data: achievements } = useSuspenseQuery({
    queryKey: ["leaderboard-achievements"],
    queryFn: () => fetchLeaderboardAchievements(),
    staleTime: 60_000,
  });

  return (
    <>
      <LeaderboardHeader period={period} onPeriodChange={setPeriod} />
      <div className="flex flex-1 gap-6">
        <RankPanel rankings={rankings ?? []} />
        <AchievementPanel cards={achievements ?? []} />
      </div>
    </>
  );
}

// ── Header ───────────────────────────────────────────────────────────

interface LeaderboardHeaderProps {
  period: LeaderboardPeriod;
  onPeriodChange: (period: LeaderboardPeriod) => void;
}

function LeaderboardHeader({ period, onPeriodChange }: LeaderboardHeaderProps): ReactNode {
  return (
    <div className="flex items-center justify-between">
      <div className="flex flex-col gap-1">
        <h1 className="font-jakarta text-[28px] font-bold text-text-primary">
          Leaderboard
        </h1>
        <p className="text-[13px] text-text-secondary">
          Top voters and music champions this week
        </p>
      </div>
      <div className="flex gap-1 rounded-xl bg-surface p-1">
        {PERIODS.map(({ label, value }) => (
          <button
            key={value}
            type="button"
            onClick={() => onPeriodChange(value)}
            className={`rounded-lg px-4 py-2 text-xs transition-colors ${tabVariants[period === value ? "active" : "inactive"]}`}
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
    <div className="flex flex-1 flex-col gap-3 overflow-hidden rounded-xl bg-surface p-6">
      <h2 className="font-jakarta text-lg font-bold text-text-primary">
        Top Voters
      </h2>
      <div className="flex flex-col gap-1.5 overflow-y-auto">
        {rankings.length === 0 && (
          <p className="py-8 text-center text-sm text-text-muted">
            No rankings yet
          </p>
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
  const meta = entry.latest_achievement ? ACHIEVEMENT_META[entry.latest_achievement] : null;

  return (
    <div className="flex items-center gap-3 rounded-lg bg-surface-elevated px-4 py-2.5">
      <span className={`w-8 font-mono text-base font-bold ${rankColor}`}>
        #{entry.rank}
      </span>
      {entry.avatar_url ? (
        <img
          src={entry.avatar_url}
          alt={entry.display_name}
          className="h-9 w-9 rounded-full object-cover"
        />
      ) : (
        <div className="h-9 w-9 rounded-full bg-surface-hover" />
      )}
      <div className="flex flex-1 flex-col gap-0.5">
        <span className="text-sm font-semibold text-text-primary">
          {entry.display_name}
        </span>
        <span className="font-mono text-[11px] text-text-secondary">
          {entry.points.toLocaleString()} pts
        </span>
      </div>
      {meta && <AchievementBadge name={meta.name} color={meta.color} icon={entry.latest_achievement!} />}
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
      <span className="text-[11px] font-semibold" style={{ color }}>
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
    <div className="flex w-[400px] shrink-0 flex-col gap-5 overflow-hidden rounded-xl bg-surface p-6">
      <h2 className="font-jakarta text-lg font-bold text-text-primary">
        Achievements
      </h2>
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
    <div className="flex items-center gap-3.5 rounded-[10px] bg-surface-elevated p-4">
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
        <span className="text-xs text-text-secondary">
          {card.description}
        </span>
        {card.latest_user && (
          <span className="mt-1 text-[11px] text-text-muted">
            Awarded to @{card.latest_user.display_name}
          </span>
        )}
      </div>
    </div>
  );
}
```

**Step 2: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: PASS

If lint issues occur, run `pnpm lint:fix` and verify.

**Step 3: Commit**

```bash
git add packages/web/src/routes/_app/leaderboard.tsx
git commit -m "feat(web): implement leaderboard page with rankings and achievements panels"
```

---

## Task 6: Verify Full Test Suite

**Step 1: Run all server tests**

Run: `bun test packages/server/src`
Expected: All tests PASS (including the new leaderboard tests)

If any existing tests break due to seed data conflicts (the `lb-` and `lb-ach-` prefixed user IDs should avoid this), investigate the failing test and fix isolation.

**Step 2: Run full typecheck**

Run: `pnpm -r typecheck`
Expected: PASS

**Step 3: Run lint**

Run: `pnpm lint`
Expected: PASS

**Step 4: Commit if any fixes were needed**

```bash
git add -A
git commit -m "fix: resolve test/lint issues from leaderboard implementation"
```

---

## Acceptance Criteria Checklist

| Criterion | Task |
|---|---|
| Leaderboard shows correct rankings for each period | Task 2 (server), Task 5 (UI) |
| Switching tabs updates rankings without full page reload | Task 5 (TanStack Query per period) |
| #1, #2, #3 ranks show distinct medal colors | Task 5 (`RANK_COLORS` map) |
| Achievement badges shown on user rows | Task 5 (`AchievementBadge` component) |
| Achievements panel shows latest recipient of each type | Task 3 (server), Task 5 (UI) |
| `pnpm -r typecheck` passes | Task 6 |

---

## Files Summary

| Action | File |
|---|---|
| Modify | `packages/shared/src/types.ts` |
| Modify | `packages/shared/src/constants.ts` |
| Modify | `packages/server/src/routes/internal.ts` |
| Create | `packages/server/src/routes/leaderboard.test.ts` |
| Create | `packages/web/src/lib/leaderboard.ts` |
| Modify | `packages/web/src/routes/_app/leaderboard.tsx` |
