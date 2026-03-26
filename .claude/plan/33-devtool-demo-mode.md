# DevTool Demo Mode — Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** Add a fully sandboxed demo mode with a separate SQLite database so users can explore the complete app with realistic test data before production release.

**Architecture:** A Proxy wrapping the `db` export + `AsyncLocalStorage` enables per-request DB routing. When a user activates demo mode, a Hono middleware wraps their request handling in the demo DB context. All existing route handlers, queries, and mutations work unmodified — they access `db` through the Proxy which transparently delegates to the correct database. Socket.IO events are scoped to demo rooms so broadcasts don't leak across modes.

**Tech Stack:** Bun `AsyncLocalStorage` (from `node:async_hooks`), `bun:sqlite` Database, Hono middleware, TanStack Start server functions, TanStack Router, React, Tailwind v4, Socket.IO rooms.

**Task spec:** `.claude/tasks/33-devtool-demo-mode.md`

---

## Critical Architecture Note: The DB Proxy Pattern

The core challenge is that all route handlers import `db` directly as a module-level singleton. We solve this with:

1. `AsyncLocalStorage<Database>` stores the current request's DB
2. The `db` export becomes a `Proxy` that delegates to `AsyncLocalStorage.getStore() ?? prodDb`
3. Demo middleware wraps `next()` in `asyncLocalStorage.run(demoDb, ...)`
4. All inline `db.prepare(...)` calls transparently route to the correct DB

**Exception:** Files with module-scoped prepared statements (`const stmt = db.prepare(...)` at top level) bypass the Proxy because the statement is bound to `prodDb` at import time. These files must be refactored to use inline `db.prepare(...)` calls. Affected files:
- `packages/server/src/lib/points.ts` (3 stmts + 1 transaction)
- `packages/server/src/lib/achievements.ts` (2 stmts)
- `packages/server/src/lib/now-playing.ts` (1 stmt)
- `packages/server/src/lib/slack-notify.ts` (2 stmts)

Files that DON'T need refactoring (run outside request context, always use prodDb):
- `packages/server/src/lib/reset-scheduler.ts` (scheduled timer, no request context)

---

## Task 1: Shared — Add `is_demo` to types and constants

**Files:**
- Modify: `packages/shared/src/types.ts:48-54`
- Modify: `packages/shared/src/constants.ts`

**Step 1: Add `is_demo` to `AuthUser` type**

```typescript
// packages/shared/src/types.ts — update AuthUser interface
export interface AuthUser {
  slack_id: string;
  display_name: string;
  avatar_url: string | null;
  email: string | null;
  is_admin: boolean;
  is_demo: boolean;
}
```

**Step 2: Add demo constants**

```typescript
// packages/shared/src/constants.ts — append at the bottom

// ── Demo mode ──────────────────────────────────────────────────────────
export const DEMO_USER_IDS = {
  DJ_PHOENIX: "UDEMO001",
  MELODY_QUEEN: "UDEMO002",
  BASS_DROP: "UDEMO003",
  CHILL_VIBES: "UDEMO004",
  DEMO_ADMIN: "UDEMO005",
} as const;

export const DEMO_SONG_COUNT = 13;
export const DEMO_USER_COUNT = 5;
```

**Step 3: Type-check**

Run: `pnpm -r typecheck`
Expected: Errors in files that use `AuthUser` without `is_demo` — we'll fix these in subsequent tasks.

**Step 4: Commit**

```bash
git add packages/shared/src/types.ts packages/shared/src/constants.ts
git commit -m "feat(shared): add is_demo to AuthUser and demo constants"
```

---

## Task 2: Server — Migration V6 (add `is_demo` to sessions)

**Files:**
- Modify: `packages/server/src/lib/db-schema.ts:113-148`

**Step 1: Add SCHEMA_V6**

```typescript
// packages/server/src/lib/db-schema.ts — after SCHEMA_V5 definition (line 115)
const SCHEMA_V6 = `
  ALTER TABLE sessions ADD COLUMN is_demo INTEGER NOT NULL DEFAULT 0;
`;
```

**Step 2: Add V6 migration block in `runMigrations`**

```typescript
// packages/server/src/lib/db-schema.ts — after the V5 migration block (after line 147)
  const v6 = db.prepare("SELECT version FROM _migrations WHERE version = 6").get();
  if (!v6) {
    db.exec(SCHEMA_V6);
    db.prepare("INSERT INTO _migrations (version) VALUES (6)").run();
  }
```

**Step 3: Type-check**

Run: `pnpm -r typecheck`
Expected: PASS (no type changes)

**Step 4: Commit**

```bash
git add packages/server/src/lib/db-schema.ts
git commit -m "feat(server): add migration V6 — is_demo column on sessions"
```

---

## Task 3: Server — AsyncLocalStorage DB context + Proxy

This is the core infrastructure. We modify `db.ts` to wrap the Database in a Proxy that delegates to request-scoped storage.

**Files:**
- Modify: `packages/server/src/lib/db.ts`

**Step 1: Rewrite `db.ts` with Proxy + AsyncLocalStorage**

```typescript
// packages/server/src/lib/db.ts
import { AsyncLocalStorage } from "node:async_hooks";
import { Database } from "bun:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DATABASE_PATH } from "./config.js";
import { runMigrations } from "./db-schema.js";

mkdirSync(dirname(DATABASE_PATH), { recursive: true });

const prodDb = new Database(DATABASE_PATH);
prodDb.exec("PRAGMA journal_mode = WAL");
prodDb.exec("PRAGMA foreign_keys = ON");

runMigrations(prodDb);

process.on("SIGTERM", () => {
  console.log("Closing database connection...");
  prodDb.close();
  process.exit(0);
});

// ── Request-scoped DB routing ────────────────────────────────────────

const dbStorage = new AsyncLocalStorage<Database>();

/** Returns the current request's DB (demo or prod). */
export function getActiveDb(): Database {
  return dbStorage.getStore() ?? prodDb;
}

/** Run a callback with a specific DB as the active database. */
export function runWithDb<T>(database: Database, fn: () => T): T {
  return dbStorage.run(database, fn);
}

/** Check if the current request is using a non-prod DB. */
export function isDemoContext(): boolean {
  const store = dbStorage.getStore();
  return store !== undefined && store !== prodDb;
}

// ── Proxy: transparent DB routing for all imports of `db` ────────────

const db: Database = new Proxy(prodDb, {
  get(_target, prop: string | symbol, _receiver) {
    const currentDb = getActiveDb();
    const value = Reflect.get(currentDb, prop);
    if (typeof value === "function") {
      return value.bind(currentDb);
    }
    return value;
  },
});

export { db, prodDb };
export default db;
```

**Step 2: Type-check**

Run: `pnpm -r typecheck`
Expected: PASS — the Proxy has the same type as `Database` via the generic parameter.

**Step 3: Commit**

```bash
git add packages/server/src/lib/db.ts
git commit -m "feat(server): add AsyncLocalStorage DB context with Proxy routing"
```

---

## Task 4: Server — Refactor module-scoped prepared statements

Four files have prepared statements cached at module scope (bound to prodDb at import time). These must be refactored to use inline `db.prepare()` calls that go through the Proxy.

**Files:**
- Modify: `packages/server/src/lib/points.ts`
- Modify: `packages/server/src/lib/achievements.ts`
- Modify: `packages/server/src/lib/now-playing.ts`
- Modify: `packages/server/src/lib/slack-notify.ts`

### Step 1: Refactor `points.ts`

Replace the entire file content:

```typescript
// packages/server/src/lib/points.ts
import type { PointEventReason } from "@music-player/shared";
import db from "./db.js";

export function awardPoints(
  userId: string,
  delta: number,
  reason: PointEventReason,
  refId?: string,
): void {
  const row = db
    .prepare("SELECT points FROM users WHERE slack_id = ?1")
    .get(userId) as { points: number } | null;

  if (!row) {
    return;
  }

  db.transaction(() => {
    db.prepare(
      "UPDATE users SET points = MAX(0, points + ?1) WHERE slack_id = ?2",
    ).run(delta, userId);
    const newRow = db
      .prepare("SELECT points FROM users WHERE slack_id = ?1")
      .get(userId) as { points: number };
    const actualDelta = newRow.points - row.points;
    db.prepare(
      "INSERT INTO point_events (user_id, delta, reason, ref_id) VALUES (?1, ?2, ?3, ?4)",
    ).run(userId, actualDelta, reason, refId ?? null);
  })();
}
```

### Step 2: Refactor `achievements.ts`

Remove the two module-scoped statements and replace with inline calls:

```typescript
// packages/server/src/lib/achievements.ts — replace lines 13-19 with nothing (delete them)
// Then update awardOnce and award functions:

function awardOnce(userId: string, type: AchievementType): Achievement | null {
  const existing = db
    .prepare("SELECT id FROM achievements WHERE user_id = ?1 AND type = ?2 LIMIT 1")
    .get(userId, type) as { id: number } | null;
  if (existing) return null;
  return db
    .prepare("INSERT INTO achievements (user_id, type) VALUES (?1, ?2) RETURNING *")
    .get(userId, type) as Achievement;
}

function award(userId: string, type: AchievementType): Achievement {
  return db
    .prepare("INSERT INTO achievements (user_id, type) VALUES (?1, ?2) RETURNING *")
    .get(userId, type) as Achievement;
}
```

### Step 3: Refactor `now-playing.ts`

Remove the module-scoped statement and inline it:

```typescript
// packages/server/src/lib/now-playing.ts — delete line 5 (const stmtDisplayName = ...)
// Update line 20 to use inline prepare:
  const nameRow = db
    .prepare("SELECT display_name FROM users WHERE slack_id = ?1")
    .get(top.added_by) as { display_name: string } | null;
```

### Step 4: Refactor `slack-notify.ts`

Remove the two module-scoped statements and inline them:

```typescript
// packages/server/src/lib/slack-notify.ts — replace lines 4-5 with nothing
// Then update functions:

export function getAppState(key: string): string | null {
  const row = db
    .prepare("SELECT value FROM app_state WHERE key = ?1")
    .get(key) as { value: string } | null;
  return row?.value ?? null;
}

export function setAppState(key: string, value: string): void {
  db.prepare("INSERT OR REPLACE INTO app_state (key, value) VALUES (?1, ?2)").run(key, value);
}
```

### Step 5: Run existing tests

Run: `bun test packages/server/src`
Expected: All existing tests PASS (behavior unchanged, just refactored from cached to inline prepare)

### Step 6: Type-check and lint

Run: `pnpm -r typecheck && pnpm lint`
Expected: PASS

### Step 7: Commit

```bash
git add packages/server/src/lib/points.ts packages/server/src/lib/achievements.ts \
  packages/server/src/lib/now-playing.ts packages/server/src/lib/slack-notify.ts
git commit -m "refactor(server): inline module-scoped prepared statements for DB Proxy compatibility"
```

---

## Task 5: Server — Demo DB manager + seed data

**Files:**
- Create: `packages/server/src/lib/demo-db.ts`
- Create: `packages/server/src/lib/demo-seed-data.ts`

### Step 1: Create `demo-seed-data.ts` — all test data constants

```typescript
// packages/server/src/lib/demo-seed-data.ts
import { DEMO_USER_IDS } from "@music-player/shared";

export interface DemoUser {
  slack_id: string;
  display_name: string;
  avatar_url: string;
  email: string;
  is_admin: number;
  points: number;
  streak_days: number;
}

export const DEMO_USERS: DemoUser[] = [
  {
    slack_id: DEMO_USER_IDS.DJ_PHOENIX,
    display_name: "DJ Phoenix",
    avatar_url: "https://i.pravatar.cc/150?u=dj-phoenix",
    email: "phoenix@demo.local",
    is_admin: 0,
    points: 145,
    streak_days: 3,
  },
  {
    slack_id: DEMO_USER_IDS.MELODY_QUEEN,
    display_name: "Melody Queen",
    avatar_url: "https://i.pravatar.cc/150?u=melody-queen",
    email: "melody@demo.local",
    is_admin: 0,
    points: 98,
    streak_days: 2,
  },
  {
    slack_id: DEMO_USER_IDS.BASS_DROP,
    display_name: "Bass Drop",
    avatar_url: "https://i.pravatar.cc/150?u=bass-drop",
    email: "bass@demo.local",
    is_admin: 0,
    points: 42,
    streak_days: 0,
  },
  {
    slack_id: DEMO_USER_IDS.CHILL_VIBES,
    display_name: "Chill Vibes",
    avatar_url: "https://i.pravatar.cc/150?u=chill-vibes",
    email: "chill@demo.local",
    is_admin: 0,
    points: 15,
    streak_days: 0,
  },
  {
    slack_id: DEMO_USER_IDS.DEMO_ADMIN,
    display_name: "Demo Admin",
    avatar_url: "https://i.pravatar.cc/150?u=demo-admin",
    email: "admin@demo.local",
    is_admin: 1,
    points: 200,
    streak_days: 5,
  },
];

export interface DemoSong {
  youtube_id: string;
  title: string;
  genre: string;
  duration_seconds: number;
  /** Index into DEMO_USERS for who "added" this song */
  owner_idx: number;
  /** "active" | "played" | "suspended" */
  status: string;
}

export const DEMO_SONGS: DemoSong[] = [
  // ── Now playing ──
  { youtube_id: "dQw4w9WgXcQ", title: "Rick Astley - Never Gonna Give You Up", genre: "Pop", duration_seconds: 213, owner_idx: 0, status: "active" },
  // ── In queue (varied votes) ──
  { youtube_id: "fJ9rUzIMcZQ", title: "Queen - Bohemian Rhapsody", genre: "Rock", duration_seconds: 354, owner_idx: 1, status: "active" },
  { youtube_id: "9bZkp7q19f0", title: "PSY - GANGNAM STYLE", genre: "K-Pop", duration_seconds: 252, owner_idx: 2, status: "active" },
  { youtube_id: "kXYiU_JCYtU", title: "Linkin Park - Numb", genre: "Rock", duration_seconds: 187, owner_idx: 0, status: "active" },
  { youtube_id: "hTWKbfoikeg", title: "Nirvana - Smells Like Teen Spirit", genre: "Rock", duration_seconds: 301, owner_idx: 3, status: "active" },
  { youtube_id: "YQHsXMglC9A", title: "Adele - Hello", genre: "Pop", duration_seconds: 367, owner_idx: 1, status: "active" },
  { youtube_id: "RgKAFK5djSk", title: "Wiz Khalifa - See You Again ft. Charlie Puth", genre: "Hip-Hop", duration_seconds: 237, owner_idx: 4, status: "active" },
  { youtube_id: "JGwWNGJdvx8", title: "Ed Sheeran - Shape of You", genre: "Pop", duration_seconds: 263, owner_idx: 2, status: "active" },
  // ── History (played) ──
  { youtube_id: "CevxZvSJLk8", title: "Katy Perry - Roar", genre: "Pop", duration_seconds: 263, owner_idx: 0, status: "played" },
  { youtube_id: "OPf0YbXqDm0", title: "Mark Ronson - Uptown Funk ft. Bruno Mars", genre: "Pop", duration_seconds: 270, owner_idx: 1, status: "played" },
  { youtube_id: "09R8_2nJtjg", title: "Maroon 5 - Sugar", genre: "Pop", duration_seconds: 235, owner_idx: 3, status: "played" },
  // ── Flagged/suspended ──
  { youtube_id: "kJQP7kiw5Fk", title: "Luis Fonsi - Despacito ft. Daddy Yankee", genre: "Reggaeton", duration_seconds: 282, owner_idx: 2, status: "suspended" },
  { youtube_id: "2Vv-BfVoq4g", title: "Ed Sheeran - Perfect", genre: "Pop", duration_seconds: 263, owner_idx: 4, status: "active" },
];

/**
 * vote map: song index → array of DEMO_USERS indexes who voted.
 * Does not include the song owner (self-vote not allowed).
 */
export const DEMO_VOTES: Record<number, number[]> = {
  0: [1, 2, 3, 4],  // 4 votes — top song (now playing)
  1: [0, 2, 3],      // 3 votes
  2: [0, 1, 4],      // 3 votes
  3: [1, 2],          // 2 votes
  4: [0, 1],          // 2 votes
  5: [0, 3],          // 2 votes
  6: [0, 1, 2],       // 3 votes
  7: [0, 1],          // 2 votes
  // played songs: no active votes needed
  // suspended song at index 11: flagged by multiple users
  12: [0, 1, 2],      // 3 votes on last active song
};

/** Flags on the suspended song (index 11) */
export const DEMO_FLAGS: Array<{ song_idx: number; user_idx: number; reason: string | null }> = [
  { song_idx: 11, user_idx: 0, reason: "Not appropriate for work" },
  { song_idx: 11, user_idx: 1, reason: "Overplayed" },
  { song_idx: 11, user_idx: 3, reason: null },
  { song_idx: 11, user_idx: 4, reason: "Too loud" },
  { song_idx: 11, user_idx: 2, reason: "Genre not suitable" },
];

export const DEMO_ACHIEVEMENTS: Array<{ user_idx: number; type: string }> = [
  { user_idx: 0, type: "early_bird" },
  { user_idx: 0, type: "streak_keeper" },
  { user_idx: 1, type: "crowd_pleaser" },
  { user_idx: 1, type: "genre_master" },
  { user_idx: 4, type: "dj_of_week" },
];
```

### Step 2: Create `demo-db.ts` — DB lifecycle manager

```typescript
// packages/server/src/lib/demo-db.ts
import { Database } from "bun:sqlite";
import { unlinkSync } from "node:fs";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import {
  POINTS_SONG_SUBMITTED,
  POINTS_VOTE_RECEIVED,
} from "@music-player/shared";
import { DATABASE_PATH } from "./config.js";
import { runMigrations } from "./db-schema.js";
import {
  DEMO_ACHIEVEMENTS,
  DEMO_FLAGS,
  DEMO_SONGS,
  DEMO_USERS,
  DEMO_VOTES,
} from "./demo-seed-data.js";
import { todayHCM } from "./time.js";

const DEMO_DB_PATH = DATABASE_PATH.replace(/\.db$/, "-demo.db");

let demoDb: Database | null = null;

export function getDemoDb(): Database {
  if (!demoDb) {
    demoDb = openDemoDb();
  }
  return demoDb;
}

function openDemoDb(): Database {
  mkdirSync(dirname(DEMO_DB_PATH), { recursive: true });
  const database = new Database(DEMO_DB_PATH);
  database.exec("PRAGMA journal_mode = WAL");
  database.exec("PRAGMA foreign_keys = ON");
  runMigrations(database);
  return database;
}

/**
 * Reset demo DB to a fresh seeded state.
 * @param realUserId  The Slack ID of the real user entering demo mode
 * @param realName    Their display name
 * @param realAvatar  Their avatar URL (nullable)
 */
export function resetAndSeedDemoDb(
  realUserId: string,
  realName: string,
  realAvatar: string | null,
): void {
  if (demoDb) {
    demoDb.close();
    demoDb = null;
  }

  try {
    unlinkSync(DEMO_DB_PATH);
  } catch {
    // File doesn't exist yet — that's fine
  }

  demoDb = openDemoDb();
  seedDemoData(demoDb, realUserId, realName, realAvatar);
}

function seedDemoData(
  database: Database,
  realUserId: string,
  realName: string,
  realAvatar: string | null,
): void {
  const today = todayHCM();

  // ── Insert demo users ────────────────────────────────────────────
  const stmtUser = database.prepare(`
    INSERT INTO users (slack_id, display_name, avatar_url, email, is_admin, points, streak_days, last_active_date)
    VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
  `);

  for (const u of DEMO_USERS) {
    stmtUser.run(u.slack_id, u.display_name, u.avatar_url, u.email, u.is_admin, u.points, u.streak_days, today);
  }

  // Insert the real user into demo DB so their actions work
  stmtUser.run(realUserId, realName, realAvatar, null, 0, 25, 1, today);

  // ── Insert demo songs ────────────────────────────────────────────
  const stmtSong = database.prepare(`
    INSERT INTO songs (youtube_url, youtube_id, title, thumbnail_url, added_by, date, status, genre, duration_seconds)
    VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
    RETURNING id
  `);

  const songIds: number[] = [];
  for (const s of DEMO_SONGS) {
    const owner = DEMO_USERS[s.owner_idx];
    const row = stmtSong.get(
      `https://www.youtube.com/watch?v=${s.youtube_id}`,
      s.youtube_id,
      s.title,
      `https://img.youtube.com/vi/${s.youtube_id}/hqdefault.jpg`,
      owner.slack_id,
      today,
      s.status,
      s.genre,
      s.duration_seconds,
    ) as { id: number };
    songIds.push(row.id);
  }

  // ── Insert votes ─────────────────────────────────────────────────
  const stmtVote = database.prepare("INSERT INTO votes (song_id, user_id) VALUES (?1, ?2)");

  for (const [songIdx, voterIdxs] of Object.entries(DEMO_VOTES)) {
    const songId = songIds[Number(songIdx)];
    if (songId === undefined) continue;
    for (const voterIdx of voterIdxs) {
      const voter = DEMO_USERS[voterIdx];
      if (!voter) continue;
      stmtVote.run(songId, voter.slack_id);
    }
  }

  // ── Insert flags ─────────────────────────────────────────────────
  const stmtFlag = database.prepare(
    "INSERT INTO flags (song_id, user_id, reason) VALUES (?1, ?2, ?3)",
  );

  for (const f of DEMO_FLAGS) {
    const songId = songIds[f.song_idx];
    const user = DEMO_USERS[f.user_idx];
    if (songId === undefined || !user) continue;
    stmtFlag.run(songId, user.slack_id, f.reason);
  }

  // ── Insert point_events ──────────────────────────────────────────
  const stmtPoints = database.prepare(
    "INSERT INTO point_events (user_id, delta, reason, ref_id) VALUES (?1, ?2, ?3, ?4)",
  );

  for (let i = 0; i < DEMO_SONGS.length; i++) {
    const song = DEMO_SONGS[i];
    const owner = DEMO_USERS[song.owner_idx];
    const songId = songIds[i];

    stmtPoints.run(owner.slack_id, POINTS_SONG_SUBMITTED, "song_submitted", String(songId));

    const voteCount = (DEMO_VOTES[i] ?? []).length;
    if (voteCount > 0) {
      stmtPoints.run(owner.slack_id, voteCount * POINTS_VOTE_RECEIVED, "vote_received", String(songId));
    }
  }

  // ── Insert achievements ──────────────────────────────────────────
  const stmtAchievement = database.prepare(
    "INSERT INTO achievements (user_id, type) VALUES (?1, ?2)",
  );

  for (const a of DEMO_ACHIEVEMENTS) {
    const user = DEMO_USERS[a.user_idx];
    if (!user) continue;
    stmtAchievement.run(user.slack_id, a.type);
  }

  // ── Insert history snapshot for yesterday ─────────────────────────
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayStr = yesterday.toISOString().slice(0, 10);

  const historySnapshot = JSON.stringify({
    date: yesterdayStr,
    songs: [
      { rank: 1, youtube_id: "CevxZvSJLk8", title: "Katy Perry - Roar", thumbnail_url: "https://img.youtube.com/vi/CevxZvSJLk8/hqdefault.jpg", added_by_name: DEMO_USERS[0].display_name, vote_count: 5 },
      { rank: 2, youtube_id: "OPf0YbXqDm0", title: "Mark Ronson - Uptown Funk ft. Bruno Mars", thumbnail_url: "https://img.youtube.com/vi/OPf0YbXqDm0/hqdefault.jpg", added_by_name: DEMO_USERS[1].display_name, vote_count: 3 },
      { rank: 3, youtube_id: "09R8_2nJtjg", title: "Maroon 5 - Sugar", thumbnail_url: "https://img.youtube.com/vi/09R8_2nJtjg/hqdefault.jpg", added_by_name: DEMO_USERS[3].display_name, vote_count: 2 },
    ],
  });

  database.prepare("INSERT INTO history (date, snapshot) VALUES (?1, ?2)").run(yesterdayStr, historySnapshot);

  // ── Set now-playing app state ────────────────────────────────────
  const nowPlayingSong = DEMO_SONGS[0];
  const nowPlayingOwner = DEMO_USERS[nowPlayingSong.owner_idx];
  const nowPlayingPayload = JSON.stringify({
    id: songIds[0],
    youtube_id: nowPlayingSong.youtube_id,
    title: nowPlayingSong.title,
    thumbnail_url: `https://img.youtube.com/vi/${nowPlayingSong.youtube_id}/hqdefault.jpg`,
    added_by_name: nowPlayingOwner.display_name,
    vote_count: (DEMO_VOTES[0] ?? []).length,
    duration_seconds: nowPlayingSong.duration_seconds,
  });

  database.prepare("INSERT OR REPLACE INTO app_state (key, value) VALUES (?1, ?2)").run("now_playing", nowPlayingPayload);
  database.prepare("INSERT OR REPLACE INTO app_state (key, value) VALUES (?1, ?2)").run("now_playing_id", String(songIds[0]));
}
```

### Step 3: Type-check and lint

Run: `pnpm -r typecheck && pnpm lint`
Expected: PASS

### Step 4: Commit

```bash
git add packages/server/src/lib/demo-db.ts packages/server/src/lib/demo-seed-data.ts
git commit -m "feat(server): add demo DB manager and seed data"
```

---

## Task 6: Server — Demo middleware (integrate into `authMiddleware`)

The demo middleware checks `is_demo` on the session and wraps route handling in the demo DB context. It integrates into the existing `authMiddleware` to avoid adding a new middleware to every route.

**Files:**
- Modify: `packages/server/src/lib/middleware.ts`

### Step 1: Add demo wrapping to `authMiddleware`

```typescript
// packages/server/src/lib/middleware.ts
import type { Context, Next } from "hono";
import { ADMIN_SLACK_ID } from "./config.js";
import db, { prodDb, runWithDb } from "./db.js";
import { getDemoDb } from "./demo-db.js";

export interface AuthenticatedUser {
  slack_id: string;
  display_name: string;
  avatar_url: string | null;
  email: string | null;
  is_admin: boolean;
}

export interface AdminEnv {
  Variables: {
    user: AuthenticatedUser;
    body: unknown;
  };
}

export async function authMiddleware(
  c: Context<AdminEnv>,
  next: Next,
): Promise<Response | undefined> {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ success: false, error: "Invalid JSON body" }, 400);
  }

  if (
    typeof body !== "object" ||
    body === null ||
    !("session_id" in body) ||
    typeof (body as Record<string, unknown>).session_id !== "string"
  ) {
    return c.json({ success: false, error: "Missing or invalid session_id" }, 400);
  }

  const sessionId = (body as Record<string, unknown>).session_id as string;
  const now = new Date().toISOString();

  // Always validate session against prod DB (sessions live in prod)
  const row = prodDb
    .prepare(
      `SELECT u.slack_id, u.display_name, u.avatar_url, u.email, u.is_admin
       FROM sessions s
       JOIN users u ON u.slack_id = s.user_id
       WHERE s.id = ?1 AND s.expires_at > ?2`,
    )
    .get(sessionId, now) as {
    slack_id: string;
    display_name: string;
    avatar_url: string | null;
    email: string | null;
    is_admin: number;
  } | null;

  if (!row) {
    return c.json({ success: false, error: "Unauthorized" }, 401);
  }

  const user: AuthenticatedUser = {
    slack_id: row.slack_id,
    display_name: row.display_name,
    avatar_url: row.avatar_url,
    email: row.email,
    is_admin: row.is_admin === 1 || (ADMIN_SLACK_ID !== "" && row.slack_id === ADMIN_SLACK_ID),
  };

  c.set("user", user);
  c.set("body", body);

  // Check demo mode — skip wrapping for demo control routes
  const path = c.req.path;
  if (!path.startsWith("/internal/demo/")) {
    const demoRow = prodDb
      .prepare("SELECT is_demo FROM sessions WHERE id = ?1")
      .get(sessionId) as { is_demo: number } | null;

    if (demoRow?.is_demo === 1) {
      const demoDatabase = getDemoDb();
      return runWithDb(demoDatabase, async () => {
        await next();
      });
    }
  }

  await next();
}

export async function adminMiddleware(
  c: Context<AdminEnv>,
  next: Next,
): Promise<Response | undefined> {
  const user = c.get("user");

  if (!user) {
    return c.json({ success: false, error: "Unauthorized" }, 401);
  }

  if (!user.is_admin) {
    return c.json({ success: false, error: "Forbidden" }, 403);
  }

  await next();
}
```

**Key changes:**
- Import `prodDb` and `runWithDb` from `db.ts`
- Import `getDemoDb` from `demo-db.ts`
- Auth validation always uses `prodDb` directly (not the Proxy)
- After auth, check `is_demo` on the session in `prodDb`
- If demo and not a demo control route, wrap `next()` in `runWithDb(demoDb, ...)`
- Demo control routes (`/internal/demo/*`) are excluded from wrapping

### Step 2: Run existing tests

Run: `bun test packages/server/src`
Expected: All PASS (auth behavior unchanged for non-demo sessions)

### Step 3: Type-check and lint

Run: `pnpm -r typecheck && pnpm lint`
Expected: PASS

### Step 4: Commit

```bash
git add packages/server/src/lib/middleware.ts
git commit -m "feat(server): integrate demo DB routing into authMiddleware"
```

---

## Task 7: Server — Demo routes (start/stop)

**Files:**
- Create: `packages/server/src/routes/demo.ts`
- Modify: `packages/server/src/routes/internal.ts` (mount the sub-app)

### Step 1: Create `demo.ts` sub-app

```typescript
// packages/server/src/routes/demo.ts
import { Hono } from "hono";
import type { AdminEnv } from "../lib/middleware.js";
import { authMiddleware } from "../lib/middleware.js";
import { prodDb } from "../lib/db.js";
import { resetAndSeedDemoDb } from "../lib/demo-db.js";

const app = new Hono<AdminEnv>();

app.use("*", authMiddleware);

app.post("/start", (c) => {
  const user = c.get("user");
  const body = c.get("body") as { session_id: string };

  // Seed demo DB with the real user's identity
  resetAndSeedDemoDb(user.slack_id, user.display_name, user.avatar_url);

  // Set is_demo flag on session in prod DB
  prodDb
    .prepare("UPDATE sessions SET is_demo = 1 WHERE id = ?1")
    .run(body.session_id);

  return c.json({
    success: true,
    data: { is_demo: true },
  });
});

app.post("/stop", (c) => {
  const body = c.get("body") as { session_id: string };

  // Clear is_demo flag on session in prod DB
  prodDb
    .prepare("UPDATE sessions SET is_demo = 0 WHERE id = ?1")
    .run(body.session_id);

  return c.json({
    success: true,
    data: { is_demo: false },
  });
});

export { app as demoRoutes };
```

### Step 2: Mount in `internal.ts`

```typescript
// packages/server/src/routes/internal.ts — add import near the top (after other imports)
import { demoRoutes } from "./demo.js";

// Mount before other routes (after the secret check middleware, around line 72)
app.route("/demo", demoRoutes);
```

### Step 3: Type-check and lint

Run: `pnpm -r typecheck && pnpm lint`
Expected: PASS

### Step 4: Commit

```bash
git add packages/server/src/routes/demo.ts packages/server/src/routes/internal.ts
git commit -m "feat(server): add /internal/demo/start and /stop routes"
```

---

## Task 8: Server — Socket.IO demo isolation

**Files:**
- Modify: `packages/server/src/lib/io.ts` (add connection handler for demo rooms)
- Modify: `packages/server/src/lib/broadcast.ts` (scope broadcasts to demo room)

### Step 1: Add connection handler to `io.ts`

```typescript
// packages/server/src/lib/io.ts
import type { SocketEventMap } from "@music-player/shared";
import { Server } from "socket.io";
import { WEB_APP_URL } from "./config.js";

export const io = new Server<Record<string, never>, SocketEventMap>({
  cors: { origin: WEB_APP_URL, credentials: true },
});

io.on("connection", (socket) => {
  const isDemo = socket.handshake.query.demo === "true";
  if (isDemo) {
    void socket.join("demo");
  }
});
```

### Step 2: Update broadcast helpers in `broadcast.ts`

```typescript
// packages/server/src/lib/broadcast.ts — add import
import { isDemoContext } from "./db.js";

// Replace each io.emit() call with a scoped helper.
// Add this private helper at the top of the file (after imports):

function emitScoped<E extends string>(event: E, ...args: unknown[]): void {
  if (isDemoContext()) {
    io.to("demo").emit(event, ...args);
  } else {
    io.emit(event, ...args);
  }
}
```

Then replace each broadcast function body:

```typescript
export function broadcastQueueUpdated(songs: RankedSong[]): void {
  emitScoped(SocketEvent.QUEUE_UPDATED, songs);
}

export function broadcastSongAdded(song: Song): void {
  emitScoped(SocketEvent.SONG_ADDED, song);
}

export function broadcastSongRemoved(songId: string, reason: string): void {
  emitScoped(SocketEvent.SONG_REMOVED, { songId, reason });
}

export function broadcastQueueReset(date: string): void {
  emitScoped(SocketEvent.QUEUE_RESET, { date });
}

export function broadcastNowPlayingChanged(song: RankedSong | null): void {
  emitScoped(SocketEvent.NOWPLAYING_CHANGED, song);
}

export function broadcastLeaderboardUpdated(entries: LeaderboardEntry[]): void {
  emitScoped(SocketEvent.LEADERBOARD_UPDATED, entries);
}
```

**Note:** `scheduleDebouncedLeaderboardBroadcast` runs in a `setTimeout` callback outside the request's AsyncLocalStorage context. This means it will default to non-demo broadcast — which is correct for production. For demo, leaderboard broadcasts from the debounced timer will go to all users, but this is an acceptable edge case since leaderboard data isn't sensitive.

### Step 3: Run existing tests

Run: `bun test packages/server/src`
Expected: All PASS

### Step 4: Type-check and lint

Run: `pnpm -r typecheck && pnpm lint`
Expected: PASS

### Step 5: Commit

```bash
git add packages/server/src/lib/io.ts packages/server/src/lib/broadcast.ts
git commit -m "feat(server): add Socket.IO demo room isolation for broadcasts"
```

---

## Task 9: Server — Update `/auth/me` to include `is_demo`

**Files:**
- Modify: `packages/server/src/routes/internal.ts:104-149` (auth/me handler)

### Step 1: Add `is_demo` to auth/me response

Find the `/auth/me` route handler and update the SQL query and response:

```typescript
// packages/server/src/routes/internal.ts — update the auth/me handler
// Change the SQL query to also select is_demo from sessions:
  const row = db
    .prepare(
      `SELECT u.slack_id, u.display_name, u.avatar_url, u.email, u.is_admin,
              s.expires_at, s.is_demo
       FROM sessions s
       JOIN users u ON u.slack_id = s.user_id
       WHERE s.id = ?1 AND s.expires_at > ?2`,
    )
    .get(data.session_id, now) as {
    slack_id: string;
    display_name: string;
    avatar_url: string | null;
    email: string | null;
    is_admin: number;
    expires_at: string;
    is_demo: number;
  } | null;

// Update the response to include is_demo:
  return c.json({
    success: true,
    data: {
      slack_id: row.slack_id,
      display_name: row.display_name,
      avatar_url: row.avatar_url,
      email: row.email,
      is_admin: row.is_admin === 1 || (ADMIN_SLACK_ID !== "" && row.slack_id === ADMIN_SLACK_ID),
      is_demo: row.is_demo === 1,
    },
  });
```

### Step 2: Type-check and lint

Run: `pnpm -r typecheck && pnpm lint`
Expected: PASS (AuthUser now has is_demo from Task 1)

### Step 3: Commit

```bash
git add packages/server/src/routes/internal.ts
git commit -m "feat(server): include is_demo in /auth/me response"
```

---

## Task 10: Web — `startDemo` and `stopDemo` server functions

**Files:**
- Create: `packages/web/src/lib/demo.ts`

### Step 1: Create server functions

```typescript
// packages/web/src/lib/demo.ts
import { createServerFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";
import { forwardToServer } from "./internal-api.js";

export const startDemo = createServerFn({ method: "POST" }).handler(
  async (): Promise<{ is_demo: boolean }> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<{ is_demo: boolean }>("/demo/start", {
      session_id: sessionId,
    });
  },
);

export const stopDemo = createServerFn({ method: "POST" }).handler(
  async (): Promise<{ is_demo: boolean }> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<{ is_demo: boolean }>("/demo/stop", {
      session_id: sessionId,
    });
  },
);
```

### Step 2: Type-check and lint

Run: `pnpm -r typecheck && pnpm lint`
Expected: PASS

### Step 3: Commit

```bash
git add packages/web/src/lib/demo.ts
git commit -m "feat(web): add startDemo and stopDemo server functions"
```

---

## Task 11: Web — Demo mode banner component

**Files:**
- Create: `packages/web/src/components/DemoBanner.tsx`

### Step 1: Create the banner

```tsx
// packages/web/src/components/DemoBanner.tsx
import { useRouter } from "@tanstack/react-router";
import { FlaskConical, X } from "lucide-react";
import type { ReactNode } from "react";
import { useState } from "react";
import { stopDemo } from "../lib/demo.js";

export function DemoBanner(): ReactNode {
  const router = useRouter();
  const [exiting, setExiting] = useState(false);

  async function handleExit(): Promise<void> {
    setExiting(true);
    try {
      await stopDemo();
      await router.navigate({ to: "/devtool" });
      router.invalidate();
    } catch {
      setExiting(false);
    }
  }

  return (
    <div className="fixed top-0 right-0 left-0 z-50 flex items-center justify-center gap-2 bg-amber-500 px-4 py-2">
      <FlaskConical size={16} className="text-amber-950" />
      <span className="text-sm font-semibold text-amber-950">
        Demo Mode — You're using sample data
      </span>
      <button
        type="button"
        onClick={handleExit}
        disabled={exiting}
        className="ml-2 inline-flex cursor-pointer items-center gap-1 rounded bg-amber-700 px-2 py-0.5 text-xs font-medium text-white transition-colors hover:bg-amber-800 disabled:opacity-50"
      >
        <X size={12} />
        {exiting ? "Exiting..." : "Exit Demo"}
      </button>
    </div>
  );
}
```

### Step 2: Add DemoBanner to the app layout

```tsx
// packages/web/src/routes/_app.tsx — add import
import { DemoBanner } from "../components/DemoBanner.js";

// In AppLayout, get user from route context and render the banner:
function AppLayout(): ReactNode {
  const { isOffline } = useRealtimeQueue();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { user } = Route.useRouteContext();
  const isDemo = user?.is_demo ?? false;

  return (
    <OfflineContext.Provider value={isOffline}>
      <div className="flex h-dvh w-full bg-page-bg">
        {sidebarOpen && (
          <button
            type="button"
            className="fixed inset-0 z-40 cursor-default bg-overlay md:hidden"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close navigation menu"
          />
        )}

        <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />

        <main className="flex flex-1 flex-col gap-5 overflow-y-auto px-4 py-4 md:gap-7 md:px-8 md:py-6 lg:px-10 lg:py-8">
          {isDemo && <DemoBanner />}

          {isOffline && !isDemo && (
            <div className="fixed top-0 left-0 right-0 z-50 flex items-center justify-center gap-2 bg-yellow-accent px-4 py-2">
              <span className="text-sm font-semibold text-page-bg">
                You're offline — reconnecting...
              </span>
            </div>
          )}

          {/* Add top padding when demo banner is showing */}
          {isDemo && <div className="h-6" />}

          <div className="flex items-center gap-3 md:hidden">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-text-secondary transition-colors duration-200 hover:text-text-primary"
              aria-label="Open navigation menu"
            >
              <Menu size={20} />
            </button>
            <span className="font-jakarta text-lg font-bold text-green-accent">SilentiumFM</span>
          </div>

          <Outlet />
        </main>
      </div>
    </OfflineContext.Provider>
  );
}
```

**Note:** You'll need to add `Route` import usage: `const { user } = Route.useRouteContext()` — check the existing component to see if `Route` is already available or needs to be referenced.

### Step 3: Type-check and lint

Run: `pnpm -r typecheck && pnpm lint`
Expected: PASS

### Step 4: Commit

```bash
git add packages/web/src/components/DemoBanner.tsx packages/web/src/routes/_app.tsx
git commit -m "feat(web): add demo mode banner with exit button"
```

---

## Task 12: Web — `/devtool` page

**Files:**
- Create: `packages/web/src/routes/_app/devtool.tsx`

### Step 1: Create the devtool page

```tsx
// packages/web/src/routes/_app/devtool.tsx
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { FlaskConical, Loader2, Music, ThumbsUp, Trophy, Users } from "lucide-react";
import type { ReactNode } from "react";
import { useState } from "react";
import { PagePending } from "../_app.js";
import { startDemo, stopDemo } from "../../lib/demo.js";

export const Route = createFileRoute("/_app/devtool")({
  pendingComponent: PagePending,
  component: DevToolPage,
});

interface FeatureCardProps {
  icon: ReactNode;
  title: string;
  description: string;
}

function FeatureCard({ icon, title, description }: FeatureCardProps): ReactNode {
  return (
    <div className="flex items-start gap-3 rounded-lg bg-surface p-4">
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-surface-elevated text-green-accent">
        {icon}
      </div>
      <div>
        <h3 className="text-sm font-semibold text-text-primary">{title}</h3>
        <p className="mt-0.5 text-sm text-text-secondary">{description}</p>
      </div>
    </div>
  );
}

function DevToolPage(): ReactNode {
  const { user } = Route.useRouteContext();
  const router = useRouter();
  const isDemo = user?.is_demo ?? false;
  const [loading, setLoading] = useState(false);

  async function handleLaunchDemo(): Promise<void> {
    setLoading(true);
    try {
      await startDemo();
      router.invalidate();
      await router.navigate({ to: "/" });
    } catch {
      setLoading(false);
    }
  }

  async function handleExitDemo(): Promise<void> {
    setLoading(true);
    try {
      await stopDemo();
      router.invalidate();
      setLoading(false);
    } catch {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-8">
      <div className="space-y-2">
        <div className="flex items-center gap-3">
          <FlaskConical size={28} className="text-green-accent" />
          <h1 className="font-jakarta text-2xl font-bold text-text-primary">DevTool</h1>
        </div>
        <p className="text-text-secondary">
          Try SilentiumFM with sample data — explore all features without affecting real data.
          Each launch creates a fresh sandbox with demo users, songs, votes, and achievements.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <FeatureCard
          icon={<Music size={20} />}
          title="13 Real Songs"
          description="YouTube videos across pop, rock, hip-hop, k-pop, and more — fully playable"
        />
        <FeatureCard
          icon={<Users size={20} />}
          title="6 Demo Users"
          description="Realistic profiles with varied activity levels, including you as a participant"
        />
        <FeatureCard
          icon={<ThumbsUp size={20} />}
          title="Full Interactivity"
          description="Add songs, vote, flag, skip — all actions work against sandboxed data"
        />
        <FeatureCard
          icon={<Trophy size={20} />}
          title="Achievements & Leaderboard"
          description="Pre-loaded points, streaks, and unlocked achievements to explore"
        />
      </div>

      {isDemo ? (
        <div className="space-y-3 rounded-lg border border-amber-500/30 bg-amber-500/10 p-5">
          <p className="text-sm font-medium text-amber-400">
            You're currently in demo mode. All changes are sandboxed.
          </p>
          <button
            type="button"
            onClick={handleExitDemo}
            disabled={loading}
            className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-amber-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-amber-700 disabled:opacity-50"
          >
            {loading && <Loader2 size={16} className="animate-spin" />}
            {loading ? "Exiting..." : "Exit Demo Mode"}
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={handleLaunchDemo}
          disabled={loading}
          className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-green-accent px-6 py-3 text-base font-semibold text-page-bg transition-colors hover:bg-green-400 disabled:opacity-50"
        >
          {loading && <Loader2 size={16} className="animate-spin" />}
          {loading ? "Launching..." : "Launch Demo"}
        </button>
      )}
    </div>
  );
}
```

### Step 2: Verify route auto-generation

Run: `pnpm --filter @music-player/web dev` briefly (or `pnpm --filter @music-player/web build`)
Expected: TanStack Router auto-generates the route in `routeTree.gen.ts`. Do NOT edit that file manually.

### Step 3: Type-check and lint

Run: `pnpm -r typecheck && pnpm lint`
Expected: PASS

### Step 4: Commit

```bash
git add packages/web/src/routes/_app/devtool.tsx
git commit -m "feat(web): add /devtool page with launch demo button"
```

---

## Task 13: Web — Sidebar navigation link

**Files:**
- Modify: `packages/web/src/components/Sidebar.tsx:32-43`

### Step 1: Add DevTool to NAV_ITEMS

Insert a new entry in the `NAV_ITEMS` array, after the History item and before the admin items:

```typescript
// packages/web/src/components/Sidebar.tsx — add import
import { FlaskConical } from "lucide-react";

// Add to NAV_ITEMS array, after History and before Users:
  { icon: FlaskConical, label: "DevTool", to: "/devtool" },
```

The final `NAV_ITEMS` array should be:
```typescript
const NAV_ITEMS: NavItemConfig[] = [
  { icon: LayoutDashboard, label: "Dashboard", to: "/" },
  { icon: ListMusic, label: "Playlist", to: "/playlist" },
  { icon: CirclePlus, label: "Add Song", to: "/add" },
  { icon: ThumbsUp, label: "Voting", to: "/voting" },
  { icon: Trophy, label: "Leaderboard", to: "/leaderboard" },
  { icon: History, label: "History", to: "/history" },
  { icon: FlaskConical, label: "DevTool", to: "/devtool" },
  { icon: Users, label: "Users", to: "/admin/users", adminOnly: true },
  { icon: Ban, label: "Blacklist", to: "/admin/blacklist", adminOnly: true },
  { icon: Flag, label: "Flagged", to: "/admin/flagged", adminOnly: true },
  { icon: Puzzle, label: "Extension", to: "/admin/extension", adminOnly: true },
];
```

### Step 2: Type-check and lint

Run: `pnpm -r typecheck && pnpm lint`
Expected: PASS

### Step 3: Commit

```bash
git add packages/web/src/components/Sidebar.tsx
git commit -m "feat(web): add DevTool link to sidebar navigation"
```

---

## Task 14: Web — Socket.IO reconnect for demo mode

When entering/exiting demo mode, the Socket.IO client must disconnect and reconnect with/without the `demo=true` query parameter so the server puts the socket in the correct room.

**Files:**
- Modify: `packages/web/src/lib/socket.ts`
- Modify: `packages/web/src/lib/demo.ts` (trigger reconnect after start/stop)

### Step 1: Add reconnect helper to `socket.ts`

```typescript
// packages/web/src/lib/socket.ts
import type { SocketEventMap } from "@music-player/shared";
import { io, type Socket } from "socket.io-client";

const socketUrl = import.meta.env.VITE_SOCKET_SERVER_URL || undefined;

export const socket: Socket<SocketEventMap> = io(socketUrl, {
  autoConnect: true,
});

/** Reconnect with demo query parameter for room assignment. */
export function reconnectSocket(isDemo: boolean): void {
  socket.disconnect();
  if (isDemo) {
    socket.io.opts.query = { demo: "true" };
  } else {
    socket.io.opts.query = {};
  }
  socket.connect();
}
```

### Step 2: Call `reconnectSocket` from demo server functions

```typescript
// packages/web/src/lib/demo.ts — update to trigger socket reconnect after start/stop
import { createServerFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";
import { forwardToServer } from "./internal-api.js";

export const startDemo = createServerFn({ method: "POST" }).handler(
  async (): Promise<{ is_demo: boolean }> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<{ is_demo: boolean }>("/demo/start", {
      session_id: sessionId,
    });
  },
);

export const stopDemo = createServerFn({ method: "POST" }).handler(
  async (): Promise<{ is_demo: boolean }> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<{ is_demo: boolean }>("/demo/stop", {
      session_id: sessionId,
    });
  },
);
```

**Note:** The `reconnectSocket` call can't happen in the server function (it runs on the server). It must be called on the client side, in the page components that call `startDemo`/`stopDemo`. Update the devtool page and demo banner:

```typescript
// In DevToolPage handleLaunchDemo:
import { reconnectSocket } from "../../lib/socket.js";

async function handleLaunchDemo(): Promise<void> {
  setLoading(true);
  try {
    await startDemo();
    reconnectSocket(true);
    router.invalidate();
    await router.navigate({ to: "/" });
  } catch {
    setLoading(false);
  }
}

// In DemoBanner handleExit:
import { reconnectSocket } from "../lib/socket.js";

async function handleExit(): Promise<void> {
  setExiting(true);
  try {
    await stopDemo();
    reconnectSocket(false);
    await router.navigate({ to: "/devtool" });
    router.invalidate();
  } catch {
    setExiting(false);
  }
}
```

### Step 3: Type-check and lint

Run: `pnpm -r typecheck && pnpm lint`
Expected: PASS

### Step 4: Commit

```bash
git add packages/web/src/lib/socket.ts packages/web/src/lib/demo.ts \
  packages/web/src/routes/_app/devtool.tsx packages/web/src/components/DemoBanner.tsx
git commit -m "feat(web): add Socket.IO reconnect for demo mode room isolation"
```

---

## Task 15: Final verification

### Step 1: Full type-check

Run: `pnpm -r typecheck`
Expected: PASS across all 3 packages

### Step 2: Full lint

Run: `pnpm lint`
Expected: PASS (run `pnpm lint:fix` if needed)

### Step 3: Run all server tests

Run: `bun test packages/server/src`
Expected: All existing tests PASS

### Step 4: Manual smoke test

Start both servers:
```bash
pnpm dev
```

Test flow:
1. Log in via Slack OAuth
2. Navigate to `/devtool` — verify page renders with "Launch Demo" button
3. Click "Launch Demo" — verify redirect to dashboard with demo data
4. Verify amber "Demo Mode" banner at top of every page
5. Navigate to `/playlist` — verify demo songs appear
6. Vote on a song — verify vote persists in demo, doesn't affect prod
7. Navigate to `/leaderboard` — verify demo users and achievements
8. Navigate to `/history` — verify yesterday's demo history
9. Click "Exit Demo" on banner — verify return to real data
10. Navigate to `/devtool` again — verify "Launch Demo" shown (not exit)
11. Verify sidebar shows "DevTool" link

### Step 5: Final commit (if any lint fixes needed)

```bash
git add -A
git commit -m "chore: lint fixes for devtool demo mode"
```
