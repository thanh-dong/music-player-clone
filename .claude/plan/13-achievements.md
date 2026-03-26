# Achievements Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** Award achievement badges to users when they meet specific milestones, stored in the `achievements` table and exposed via two internal API endpoints.

**Architecture:** A new `lib/achievements.ts` module holds all badge-checking logic and is called from two points: the `songs/add` route (for `song_submitted` trigger) and `reset-scheduler.ts` (for `daily_reset` and `weekly_reset` triggers). Two new internal routes (`/achievements/check` and `/achievements/user`) are added to the existing `internal.ts` Hono app.

**Tech Stack:** Hono (server routes), bun:sqlite (prepared statements + transactions), Zod (validation), `@music-player/shared` types, `bun:test` (tests).

---

## Achievement Definitions Reference

| Badge ID | Trigger | Frequency | Condition |
|---|---|---|---|
| `early_bird` | `song_submitted` | Daily | First song of the day submitted |
| `genre_master` | `song_submitted` | One-time | User has submitted songs in 5+ distinct genres |
| `streak_keeper` | `daily_reset` | Milestone | User's `streak_days` reached 5+ |
| `crowd_pleaser` | `daily_reset` | Daily | User received the most votes on their songs today |
| `comeback_kid` | `daily_reset` | One-time | A user's song started in bottom 50% by votes but ended at rank #1 |
| `hot_streak` | `daily_reset` | One-time | 3+ consecutive songs by the same user in today's ranked playlist |
| `dj_of_week` | `weekly_reset` | Weekly | User with the most points earned in the current ISO week |

---

## Task 1: Add `Achievement` type to shared package

**Files:**
- Modify: `packages/shared/src/types.ts`
- Modify: `packages/shared/src/constants.ts`

**Step 1: Add `Achievement` interface and `AchievementType` union to types.ts**

Add after the `PointEvent` interface (around line 241):

```typescript
export type AchievementType =
  | "early_bird"
  | "genre_master"
  | "streak_keeper"
  | "crowd_pleaser"
  | "comeback_kid"
  | "hot_streak"
  | "dj_of_week";

export interface Achievement {
  id: number;
  user_id: string;
  type: AchievementType;
  earned_at: string;
}

export interface AchievementCount {
  type: AchievementType;
  count: number;
  last_earned_at: string;
}
```

**Step 2: Add achievement constants to constants.ts**

Add after `POINTS_SONG_SUSPENDED_CLAWBACK`:

```typescript
export const ACHIEVEMENT_GENRE_MASTER_THRESHOLD = 5;
export const ACHIEVEMENT_STREAK_KEEPER_THRESHOLD = 5;
export const ACHIEVEMENT_HOT_STREAK_CONSECUTIVE = 3;
```

**Step 3: Type-check**

Run: `pnpm -r typecheck`
Expected: No errors

**Step 4: Commit**

```bash
git add packages/shared/src/types.ts packages/shared/src/constants.ts
git commit -m "feat(shared): add Achievement type, AchievementType union, and achievement constants"
```

---

## Task 2: Create `lib/achievements.ts` with check logic

**Files:**
- Create: `packages/server/src/lib/achievements.ts`
- Test: `packages/server/src/lib/achievements.test.ts`

All achievement logic lives here. This module exports one function: `checkAchievements(trigger, userId?)` which runs the relevant checks and inserts rows into the `achievements` table, returning newly awarded achievements.

**Step 1: Write the failing tests**

```typescript
// packages/server/src/lib/achievements.test.ts
import { beforeEach, describe, expect, it } from "bun:test";

const { default: db } = await import("./db.js");
const { checkAchievements } = await import("./achievements.js");

function seedUser(slackId: string): void {
  db.prepare(`INSERT OR IGNORE INTO users (slack_id, display_name) VALUES (?1, ?2)`).run(
    slackId,
    "Test User",
  );
}

function seedSong(addedBy: string, genre: string | null = null, dateStr?: string): number {
  const { todayHCM } = require("./time.js");
  const date = dateStr ?? todayHCM();
  const youtubeId = `yt-${crypto.randomUUID().slice(0, 8)}`;
  const result = db
    .prepare(
      `INSERT INTO songs (youtube_url, youtube_id, title, added_by, date, genre)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6) RETURNING id`,
    )
    .get(
      `https://youtube.com/watch?v=${youtubeId}`,
      youtubeId,
      "Test Song",
      addedBy,
      date,
      genre,
    ) as { id: number };
  return result.id;
}

function getAchievements(userId: string, type?: string): Array<{ type: string }> {
  if (type) {
    return db
      .prepare(`SELECT type FROM achievements WHERE user_id = ?1 AND type = ?2`)
      .all(userId, type) as Array<{ type: string }>;
  }
  return db
    .prepare(`SELECT type FROM achievements WHERE user_id = ?1`)
    .all(userId) as Array<{ type: string }>;
}

describe("checkAchievements: song_submitted trigger", () => {
  let userId: string;

  beforeEach(() => {
    userId = `U-${crypto.randomUUID()}`;
    seedUser(userId);
  });

  it("awards early_bird to first submitter of the day", async () => {
    seedSong(userId);
    const awarded = await checkAchievements("song_submitted", userId);
    expect(awarded.some((a) => a.type === "early_bird")).toBe(true);
    expect(getAchievements(userId, "early_bird")).toHaveLength(1);
  });

  it("does NOT award early_bird if another user already submitted today", async () => {
    const otherId = `U-${crypto.randomUUID()}`;
    seedUser(otherId);
    seedSong(otherId); // other user submits first
    seedSong(userId);  // our user is second
    const awarded = await checkAchievements("song_submitted", userId);
    expect(awarded.some((a) => a.type === "early_bird")).toBe(false);
  });

  it("awards genre_master when user reaches 5 distinct genres", async () => {
    const genres = ["Pop", "Rock", "Jazz", "Metal", "Electronic"];
    for (const g of genres) {
      seedSong(userId, g);
    }
    const awarded = await checkAchievements("song_submitted", userId);
    expect(awarded.some((a) => a.type === "genre_master")).toBe(true);
    expect(getAchievements(userId, "genre_master")).toHaveLength(1);
  });

  it("does NOT award genre_master twice for the same user", async () => {
    const genres = ["Pop", "Rock", "Jazz", "Metal", "Electronic"];
    for (const g of genres) {
      seedSong(userId, g);
    }
    // Pre-insert the achievement
    db.prepare(`INSERT INTO achievements (user_id, type) VALUES (?1, ?2)`).run(
      userId,
      "genre_master",
    );
    const awarded = await checkAchievements("song_submitted", userId);
    expect(awarded.some((a) => a.type === "genre_master")).toBe(false);
    expect(getAchievements(userId, "genre_master")).toHaveLength(1);
  });

  it("does NOT award genre_master with fewer than 5 distinct genres", async () => {
    seedSong(userId, "Pop");
    seedSong(userId, "Rock");
    const awarded = await checkAchievements("song_submitted", userId);
    expect(awarded.some((a) => a.type === "genre_master")).toBe(false);
  });
});

describe("checkAchievements: daily_reset trigger", () => {
  it("awards streak_keeper when user streak_days reaches 5", async () => {
    const userId = `U-${crypto.randomUUID()}`;
    seedUser(userId);
    db.prepare(`UPDATE users SET streak_days = 5 WHERE slack_id = ?1`).run(userId);
    const awarded = await checkAchievements("daily_reset");
    const streakAwards = awarded.filter((a) => a.type === "streak_keeper" && a.user_id === userId);
    expect(streakAwards).toHaveLength(1);
    expect(getAchievements(userId, "streak_keeper")).toHaveLength(1);
  });

  it("does NOT award streak_keeper twice to the same user", async () => {
    const userId = `U-${crypto.randomUUID()}`;
    seedUser(userId);
    db.prepare(`UPDATE users SET streak_days = 5 WHERE slack_id = ?1`).run(userId);
    db.prepare(`INSERT INTO achievements (user_id, type) VALUES (?1, ?2)`).run(
      userId,
      "streak_keeper",
    );
    const awarded = await checkAchievements("daily_reset");
    const streakAwards = awarded.filter((a) => a.type === "streak_keeper" && a.user_id === userId);
    expect(streakAwards).toHaveLength(0);
  });

  it("awards crowd_pleaser to user with most votes on their songs today", async () => {
    const { todayHCM } = await import("./time.js");
    const today = todayHCM();
    const owner1 = `U-${crypto.randomUUID()}`;
    const owner2 = `U-${crypto.randomUUID()}`;
    const voter1 = `UV-${crypto.randomUUID()}`;
    const voter2 = `UV-${crypto.randomUUID()}`;
    for (const id of [owner1, owner2, voter1, voter2]) seedUser(id);

    const song1 = seedSong(owner1, null, today);
    const song2 = seedSong(owner2, null, today);

    // Give song1 (owner1) 2 votes, song2 (owner2) 1 vote
    db.prepare(`INSERT INTO votes (song_id, user_id) VALUES (?1, ?2)`).run(song1, voter1);
    db.prepare(`INSERT INTO votes (song_id, user_id) VALUES (?1, ?2)`).run(song1, voter2);
    db.prepare(`INSERT INTO votes (song_id, user_id) VALUES (?1, ?2)`).run(song2, voter1);

    const awarded = await checkAchievements("daily_reset");
    const crowdAwards = awarded.filter((a) => a.type === "crowd_pleaser");
    expect(crowdAwards.some((a) => a.user_id === owner1)).toBe(true);
    expect(crowdAwards.some((a) => a.user_id === owner2)).toBe(false);
  });

  it("awards hot_streak when 3+ consecutive songs belong to the same user", async () => {
    const { todayHCM } = await import("./time.js");
    const today = todayHCM();
    const userId = `U-${crypto.randomUUID()}`;
    const otherId = `U-${crypto.randomUUID()}`;
    const voter = `UV-${crypto.randomUUID()}`;
    for (const id of [userId, otherId, voter]) seedUser(id);

    // userId submits 3 songs, all get more votes than otherId's song
    const s1 = seedSong(userId, null, today);
    const s2 = seedSong(userId, null, today);
    const s3 = seedSong(userId, null, today);
    const s4 = seedSong(otherId, null, today);

    // Give s1, s2, s3 each 3 votes and s4 zero → they rank 1,2,3
    for (const sid of [s1, s2, s3]) {
      db.prepare(`INSERT INTO votes (song_id, user_id) VALUES (?1, ?2)`).run(sid, voter);
    }

    const awarded = await checkAchievements("daily_reset");
    const hotAwards = awarded.filter(
      (a) => a.type === "hot_streak" && a.user_id === userId,
    );
    expect(hotAwards.length).toBeGreaterThan(0);
  });
});

describe("checkAchievements: weekly_reset trigger", () => {
  it("awards dj_of_week to the user with the most points earned this week", async () => {
    const { todayHCM } = await import("./time.js");
    const today = todayHCM();
    const userId = `U-${crypto.randomUUID()}`;
    const otherId = `U-${crypto.randomUUID()}`;
    for (const id of [userId, otherId]) seedUser(id);

    // Give userId more point events this week
    db.prepare(
      `INSERT INTO point_events (user_id, delta, reason, created_at) VALUES (?1, 10, 'song_submitted', ?2)`,
    ).run(userId, `${today}T00:00:00Z`);
    db.prepare(
      `INSERT INTO point_events (user_id, delta, reason, created_at) VALUES (?1, 5, 'vote_received', ?2)`,
    ).run(otherId, `${today}T00:00:00Z`);

    const awarded = await checkAchievements("weekly_reset");
    const djAwards = awarded.filter((a) => a.type === "dj_of_week");
    expect(djAwards.some((a) => a.user_id === userId)).toBe(true);
  });
});
```

**Step 2: Run tests to verify they fail**

Run: `bun test packages/server/src/lib/achievements.test.ts`
Expected: FAIL with "Cannot find module ./achievements.js"

**Step 3: Implement `lib/achievements.ts`**

```typescript
// packages/server/src/lib/achievements.ts
import type { Achievement, AchievementType } from "@music-player/shared";
import {
  ACHIEVEMENT_GENRE_MASTER_THRESHOLD,
  ACHIEVEMENT_HOT_STREAK_CONSECUTIVE,
  ACHIEVEMENT_STREAK_KEEPER_THRESHOLD,
} from "@music-player/shared";
import db from "./db.js";
import { todayHCM } from "./time.js";

// ── Prepared statements ──────────────────────────────────────────────

const stmtInsertAchievement = db.prepare<Achievement, [string, string]>(
  `INSERT INTO achievements (user_id, type) VALUES (?1, ?2) RETURNING *`,
);

const stmtHasAchievement = db.prepare<{ id: number }, [string, string]>(
  `SELECT id FROM achievements WHERE user_id = ?1 AND type = ?2 LIMIT 1`,
);

// ── Helper: award if not already held (for one-time achievements) ────

function awardOnce(userId: string, type: AchievementType): Achievement | null {
  const existing = stmtHasAchievement.get(userId, type);
  if (existing) return null;
  return stmtInsertAchievement.get(userId, type) as Achievement;
}

// ── Helper: award unconditionally (for repeatable achievements) ──────

function award(userId: string, type: AchievementType): Achievement {
  return stmtInsertAchievement.get(userId, type) as Achievement;
}

// ── Check: early_bird ────────────────────────────────────────────────

function checkEarlyBird(userId: string): Achievement | null {
  const today = todayHCM();
  // Count songs added today across all users, ordered by created_at
  const firstRow = db
    .prepare(
      `SELECT added_by FROM songs WHERE date = ?1 AND status != 'blacklisted'
       ORDER BY created_at ASC LIMIT 1`,
    )
    .get(today) as { added_by: string } | null;

  if (!firstRow || firstRow.added_by !== userId) return null;

  // Award (repeatable — one per day)
  return award(userId, "early_bird");
}

// ── Check: genre_master ──────────────────────────────────────────────

function checkGenreMaster(userId: string): Achievement | null {
  const row = db
    .prepare(
      `SELECT COUNT(DISTINCT genre) AS cnt
       FROM songs
       WHERE added_by = ?1 AND genre IS NOT NULL`,
    )
    .get(userId) as { cnt: number };

  if (row.cnt < ACHIEVEMENT_GENRE_MASTER_THRESHOLD) return null;
  return awardOnce(userId, "genre_master");
}

// ── Check: streak_keeper ─────────────────────────────────────────────

type UserStreakRow = { slack_id: string; streak_days: number };

function checkStreakKeeper(): Achievement[] {
  const users = db
    .prepare(
      `SELECT slack_id, streak_days FROM users WHERE streak_days >= ?1`,
    )
    .all(ACHIEVEMENT_STREAK_KEEPER_THRESHOLD) as UserStreakRow[];

  const awarded: Achievement[] = [];
  for (const u of users) {
    const a = awardOnce(u.slack_id, "streak_keeper");
    if (a) awarded.push(a);
  }
  return awarded;
}

// ── Check: crowd_pleaser ─────────────────────────────────────────────

type VoteSumRow = { added_by: string; total_votes: number };

function checkCrowdPleaser(): Achievement[] {
  const today = todayHCM();

  const rows = db
    .prepare(
      `SELECT s.added_by, COUNT(v.user_id) AS total_votes
       FROM songs s
       LEFT JOIN votes v ON v.song_id = s.id
       WHERE s.date = ?1 AND s.status = 'active'
       GROUP BY s.added_by
       ORDER BY total_votes DESC`,
    )
    .all(today) as VoteSumRow[];

  if (rows.length === 0) return [];

  // Award the top vote-getter (ties: all users with same top count get it)
  const topVotes = rows[0].total_votes;
  if (topVotes === 0) return [];

  const awarded: Achievement[] = [];
  for (const row of rows) {
    if (row.total_votes < topVotes) break;
    const a = award(row.added_by, "crowd_pleaser");
    awarded.push(a);
  }
  return awarded;
}

// ── Check: hot_streak ────────────────────────────────────────────────

type RankedRow = { added_by: string };

function checkHotStreak(): Achievement[] {
  const today = todayHCM();

  // Get today's ranked playlist (same order as playlist/today)
  const rows = db
    .prepare(
      `SELECT s.added_by
       FROM songs s
       LEFT JOIN votes v ON v.song_id = s.id
       WHERE s.date = ?1 AND s.status = 'active'
       GROUP BY s.id
       ORDER BY COUNT(v.user_id) DESC, s.created_at ASC`,
    )
    .all(today) as RankedRow[];

  if (rows.length < ACHIEVEMENT_HOT_STREAK_CONSECUTIVE) return [];

  const awarded: Achievement[] = [];
  // Slide a window of size ACHIEVEMENT_HOT_STREAK_CONSECUTIVE
  for (let i = 0; i <= rows.length - ACHIEVEMENT_HOT_STREAK_CONSECUTIVE; i++) {
    const window = rows.slice(i, i + ACHIEVEMENT_HOT_STREAK_CONSECUTIVE);
    const allSame = window.every((r) => r.added_by === window[0].added_by);
    if (allSame) {
      const userId = window[0].added_by;
      const a = awardOnce(userId, "hot_streak");
      if (a) awarded.push(a);
    }
  }
  return awarded;
}

// ── Check: comeback_kid ──────────────────────────────────────────────
// A song starts in the bottom 50% by votes at some point during the day
// and ends at rank #1. We approximate: rank at insertion vs final rank.
// Since we don't snapshot intra-day ranks, we check: if the song was
// submitted when there were already N other songs with more initial votes,
// placing it below 50% at submission time, and it ended at rank 1 today.

function checkComebackKid(): Achievement[] {
  const today = todayHCM();

  // Find today's rank #1 song
  type Rank1Row = { id: number; added_by: string; vote_count: number };
  const rank1 = db
    .prepare(
      `SELECT s.id, s.added_by, COUNT(v.user_id) AS vote_count
       FROM songs s
       LEFT JOIN votes v ON v.song_id = s.id
       WHERE s.date = ?1 AND s.status = 'active'
       GROUP BY s.id
       ORDER BY vote_count DESC, s.created_at ASC
       LIMIT 1`,
    )
    .get(today) as Rank1Row | null;

  if (!rank1 || rank1.vote_count === 0) return [];

  // Check if there was a song with more votes at the time this song was added.
  // Proxy: count songs added BEFORE this song that have at least as many votes.
  type SongRow = { created_at: string };
  const songRow = db
    .prepare(`SELECT created_at FROM songs WHERE id = ?1`)
    .get(rank1.id) as SongRow | null;
  if (!songRow) return [];

  // Count active songs from today that were created before rank1 and have >= rank1.vote_count votes
  const totalTodaySongs = db
    .prepare(`SELECT COUNT(*) as cnt FROM songs WHERE date = ?1 AND status = 'active'`)
    .get(today) as { cnt: number };

  const songsBeforeWithMoreVotes = db
    .prepare(
      `SELECT COUNT(*) AS cnt
       FROM songs s
       LEFT JOIN votes v ON v.song_id = s.id
       WHERE s.date = ?1 AND s.status = 'active'
         AND s.created_at < ?2
       GROUP BY s.id
       HAVING COUNT(v.user_id) >= ?3`,
    )
    .all(today, songRow.created_at, rank1.vote_count) as Array<{ cnt: number }>;

  // "Bottom 50% at submission" = rank at submission > totalSongs/2
  // We approximate: if at submission time, there were songs ahead of it in vote count
  // covering more than half the total songs, it was in the bottom half
  const songsBehindAtStart = totalTodaySongs.cnt - songsBeforeWithMoreVotes.length - 1;
  const wasInBottom50 = songsBehindAtStart > totalTodaySongs.cnt / 2;

  // Simpler, more robust check: was there at least 1 song before it with >= votes?
  // The task says "starts in bottom 50%", which means at least half the songs ranked above it.
  // We use: songsBeforeWithMoreVotes.length >= Math.ceil(totalTodaySongs.cnt / 2)
  if (songsBeforeWithMoreVotes.length < Math.ceil(totalTodaySongs.cnt / 2)) return [];

  const a = awardOnce(rank1.added_by, "comeback_kid");
  return a ? [a] : [];
}

// ── Check: dj_of_week ────────────────────────────────────────────────

type WeeklyPointsRow = { user_id: string; weekly_points: number };

function checkDjOfWeek(): Achievement[] {
  // Sum point_events for the current ISO week (Mon–Sun HCM)
  const today = todayHCM();
  // SQLite strftime('%W') gives week number; use date('now', 'weekday 0', '-6 days') for Mon
  // Simpler: filter created_at >= Monday of this week in UTC (close enough for weekly award)
  const rows = db
    .prepare(
      `SELECT user_id, SUM(delta) AS weekly_points
       FROM point_events
       WHERE created_at >= date(?1, 'weekday 1', '-7 days')
         AND delta > 0
       GROUP BY user_id
       ORDER BY weekly_points DESC`,
    )
    .all(today) as WeeklyPointsRow[];

  if (rows.length === 0) return [];

  const topPoints = rows[0].weekly_points;
  if (topPoints <= 0) return [];

  const awarded: Achievement[] = [];
  for (const row of rows) {
    if (row.weekly_points < topPoints) break;
    const a = award(row.user_id, "dj_of_week");
    awarded.push(a);
  }
  return awarded;
}

// ── Public API ───────────────────────────────────────────────────────

export type AchievementTrigger = "song_submitted" | "daily_reset" | "weekly_reset";

export function checkAchievements(
  trigger: AchievementTrigger,
  userId?: string,
): Achievement[] {
  const awarded: Achievement[] = [];

  if (trigger === "song_submitted") {
    if (!userId) return [];
    const eb = checkEarlyBird(userId);
    if (eb) awarded.push(eb);
    const gm = checkGenreMaster(userId);
    if (gm) awarded.push(gm);
  }

  if (trigger === "daily_reset") {
    awarded.push(...checkStreakKeeper());
    awarded.push(...checkCrowdPleaser());
    awarded.push(...checkHotStreak());
    awarded.push(...checkComebackKid());
  }

  if (trigger === "weekly_reset") {
    awarded.push(...checkDjOfWeek());
  }

  return awarded;
}
```

**Step 4: Run tests to verify they pass**

Run: `bun test packages/server/src/lib/achievements.test.ts`
Expected: All tests pass

**Step 5: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors. Run `pnpm lint:fix` if there are auto-fixable lint issues.

**Step 6: Commit**

```bash
git add packages/server/src/lib/achievements.ts packages/server/src/lib/achievements.test.ts
git commit -m "feat(achievements): add achievement check logic with tests"
```

---

## Task 3: Add `POST /achievements/check` and `POST /achievements/user` routes to `internal.ts`

**Files:**
- Modify: `packages/server/src/routes/internal.ts`
- Test: `packages/server/src/routes/internal.achievements.test.ts`

**Step 1: Write failing tests**

```typescript
// packages/server/src/routes/internal.achievements.test.ts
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

function seedUser(slackId: string): void {
  db.prepare(`INSERT OR IGNORE INTO users (slack_id, display_name) VALUES (?1, ?2)`).run(
    slackId,
    "Test User",
  );
}

function seedSong(addedBy: string, genre: string | null = null): number {
  const { todayHCM } = require("../lib/time.js");
  const youtubeId = `yt-${crypto.randomUUID().slice(0, 8)}`;
  const result = db
    .prepare(
      `INSERT INTO songs (youtube_url, youtube_id, title, added_by, date, genre)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6) RETURNING id`,
    )
    .get(
      `https://youtube.com/watch?v=${youtubeId}`,
      youtubeId,
      "Test Song",
      addedBy,
      todayHCM(),
      genre,
    ) as { id: number };
  return result.id;
}

describe("POST /internal/achievements/check", () => {
  let userId: string;

  beforeEach(() => {
    userId = `U-${crypto.randomUUID()}`;
    seedUser(userId);
  });

  it("returns 400 with invalid trigger", async () => {
    const res = await post("/achievements/check", { trigger: "bad_trigger" });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.success).toBe(false);
  });

  it("returns 400 when song_submitted trigger missing user_id", async () => {
    const res = await post("/achievements/check", { trigger: "song_submitted" });
    expect(res.status).toBe(400);
  });

  it("awards early_bird on song_submitted trigger", async () => {
    seedSong(userId);
    const res = await post("/achievements/check", {
      trigger: "song_submitted",
      user_id: userId,
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.awarded.some((a: { type: string }) => a.type === "early_bird")).toBe(true);
  });

  it("runs daily_reset trigger without error", async () => {
    const res = await post("/achievements/check", { trigger: "daily_reset" });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(Array.isArray(body.data.awarded)).toBe(true);
  });

  it("runs weekly_reset trigger without error", async () => {
    const res = await post("/achievements/check", { trigger: "weekly_reset" });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
  });

  it("returns 403 without secret", async () => {
    const res = await app.fetch(
      new Request("http://localhost/internal/achievements/check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ trigger: "daily_reset" }),
      }),
    );
    expect(res.status).toBe(403);
  });
});

describe("POST /internal/achievements/user", () => {
  it("returns achievements grouped by type with count", async () => {
    const userId = `U-${crypto.randomUUID()}`;
    seedUser(userId);
    db.prepare(`INSERT INTO achievements (user_id, type) VALUES (?1, ?2)`).run(
      userId,
      "early_bird",
    );
    db.prepare(`INSERT INTO achievements (user_id, type) VALUES (?1, ?2)`).run(
      userId,
      "early_bird",
    );
    db.prepare(`INSERT INTO achievements (user_id, type) VALUES (?1, ?2)`).run(
      userId,
      "genre_master",
    );

    const res = await post("/achievements/user", { user_id: userId });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);

    const counts: Array<{ type: string; count: number }> = body.data.counts;
    const eb = counts.find((c) => c.type === "early_bird");
    expect(eb?.count).toBe(2);
    const gm = counts.find((c) => c.type === "genre_master");
    expect(gm?.count).toBe(1);
  });

  it("returns 400 if user_id missing", async () => {
    const res = await post("/achievements/user", {});
    expect(res.status).toBe(400);
  });
});
```

**Step 2: Run tests to verify they fail**

Run: `bun test packages/server/src/routes/internal.achievements.test.ts`
Expected: FAIL with 404 on achievements routes

**Step 3: Add routes to `internal.ts`**

At the top of the file, add to existing imports:
```typescript
import type { Achievement, AchievementCount } from "@music-player/shared";
import { checkAchievements } from "../lib/achievements.js";
```

Add at the end of `internal.ts`, before the `export` line:

```typescript
// ── Achievement routes ────────────────────────────────────────────────

const achievementCheckSchema = z.object({
  trigger: z.enum(["song_submitted", "daily_reset", "weekly_reset"]),
  user_id: z.string().optional(),
}).refine(
  (d) => d.trigger !== "song_submitted" || d.user_id !== undefined,
  { message: "user_id is required for song_submitted trigger" },
);

app.post("/achievements/check", async (c): Promise<Response> => {
  const [data, error] = await validate(achievementCheckSchema, c);
  if (error) return error;

  const awarded = checkAchievements(data.trigger, data.user_id);
  return c.json({ success: true, data: { awarded } });
});

const achievementUserSchema = z.object({
  user_id: z.string().min(1, "user_id is required"),
});

app.post("/achievements/user", async (c): Promise<Response> => {
  const [data, error] = await validate(achievementUserSchema, c);
  if (error) return error;

  const rows = db
    .prepare(
      `SELECT type, COUNT(*) as count, MAX(earned_at) as last_earned_at
       FROM achievements
       WHERE user_id = ?1
       GROUP BY type
       ORDER BY last_earned_at DESC`,
    )
    .all(data.user_id) as Array<{ type: string; count: number; last_earned_at: string }>;

  const counts: AchievementCount[] = rows.map((r) => ({
    type: r.type as AchievementCount["type"],
    count: r.count,
    last_earned_at: r.last_earned_at,
  }));

  return c.json({ success: true, data: { counts } });
});
```

**Step 4: Run tests to verify they pass**

Run: `bun test packages/server/src/routes/internal.achievements.test.ts`
Expected: All tests pass

**Step 5: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 6: Commit**

```bash
git add packages/server/src/routes/internal.ts packages/server/src/routes/internal.achievements.test.ts
git commit -m "feat(achievements): add POST /achievements/check and /achievements/user routes"
```

---

## Task 4: Integrate `checkAchievements` into song submission and daily/weekly resets

**Files:**
- Modify: `packages/server/src/routes/internal.ts` (songs/add route)
- Modify: `packages/server/src/lib/reset-scheduler.ts`

**Step 1: Call `checkAchievements` after song submission**

In `internal.ts`, after the existing `awardPoints(user.slack_id, POINTS_SONG_SUBMITTED, "song_submitted", String(song.id));` line in the `songs/add` handler, add:

```typescript
checkAchievements("song_submitted", user.slack_id);
```

This needs the import added at the top (if not already done in Task 3):
```typescript
import { checkAchievements } from "../lib/achievements.js";
```

**Step 2: Verify `songs/add` test still passes**

Run: `bun test packages/server/src/routes/internal.points-song.test.ts`
Expected: All tests pass

**Step 3: Call `checkAchievements` in daily and weekly resets**

In `reset-scheduler.ts`, add the import at the top:
```typescript
import { checkAchievements } from "./achievements.js";
```

In the `runDailyReset()` function, after the `broadcastQueueReset(today);` line, add:
```typescript
checkAchievements("daily_reset");

// Weekly reset runs on Monday (ISO weekday 1)
const nowHCM = new Date().toLocaleDateString("en-US", {
  timeZone: HCM_TIMEZONE,
  weekday: "short",
});
if (nowHCM === "Mon") {
  checkAchievements("weekly_reset");
}
```

**Step 4: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 5: Commit**

```bash
git add packages/server/src/routes/internal.ts packages/server/src/lib/reset-scheduler.ts
git commit -m "feat(achievements): trigger achievement checks on song submission and daily/weekly resets"
```

---

## Task 5: Final validation

**Step 1: Run all server tests**

Run: `bun test packages/server/src`
Expected: All existing and new tests pass

**Step 2: Full type-check**

Run: `pnpm -r typecheck`
Expected: No errors

**Step 3: Lint**

Run: `pnpm lint`
Expected: No errors or only auto-fixable issues

**Step 4: Commit if anything was auto-fixed**

```bash
pnpm lint:fix
git add -p
git commit -m "chore: fix lint issues in achievements implementation"
```

---

## Acceptance Criteria Mapping

| Criterion | Task |
|---|---|
| Early Bird awarded to first submitter each day | Task 2 (checkEarlyBird), Task 4 (trigger hook) |
| DJ of the Week awarded on Monday | Task 2 (checkDjOfWeek), Task 4 (weekly reset hook) |
| Streak Keeper awarded after 5 consecutive days | Task 2 (checkStreakKeeper) |
| Genre Master awarded at 5 distinct genres | Task 2 (checkGenreMaster) |
| Achievements stored in DB with timestamp | Task 2 (stmtInsertAchievement uses DEFAULT datetime('now')) |
| Early Bird can be earned multiple days | Task 2 (award() not awardOnce()) |
| `pnpm -r typecheck` passes | Task 5 |
