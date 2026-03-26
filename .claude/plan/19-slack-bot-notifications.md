# Slack Bot Notifications Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** Post automated Slack messages to the #music channel: "Now Playing" when the top-ranked song changes, a daily summary before midnight reset, and a reset announcement after archiving.

**Architecture:** Add a `slack-notify.ts` lib module with a `postToMusic()` function. Add an `app_state` table (via schema migration) to track the current `now_playing_id`. Hook into `addSongCore()`, the vote toggle handler, and `runDailyReset()`. All Slack failures are logged but never crash the server.

**Tech Stack:** Hono + Bun runtime, bun:sqlite, native `fetch` for Slack API, `SLACK_BOT_TOKEN` and `SLACK_MUSIC_CHANNEL_ID` already in `config.ts`.

---

## Task 1: Add `app_state` DB Migration

**Files:**
- Modify: `packages/server/src/lib/db-schema.ts`

The `app_state` table stores simple key/value pairs for server-side state (e.g., `now_playing_id`). This requires a new migration version (V4).

**Step 1: Add SCHEMA_V4 and apply it in `runMigrations`**

```typescript
// In db-schema.ts, after SCHEMA_V3:

const SCHEMA_V4 = `
  CREATE TABLE IF NOT EXISTS app_state (
    key    TEXT PRIMARY KEY,
    value  TEXT NOT NULL
  );
`;

// In runMigrations(), after the v3 block:
const v4 = db.prepare("SELECT version FROM _migrations WHERE version = 4").get();
if (!v4) {
  db.exec(SCHEMA_V4);
  db.prepare("INSERT INTO _migrations (version) VALUES (4)").run();
}
```

**Step 2: Type-check**

Run: `pnpm -r typecheck`
Expected: No errors

**Step 3: Commit**

```bash
git add packages/server/src/lib/db-schema.ts
git commit -m "feat(db): add app_state table migration (v4)"
```

---

## Task 2: Create `slack-notify.ts` Module

**Files:**
- Create: `packages/server/src/lib/slack-notify.ts`

This module exposes two exported functions:
- `postToMusic(text)` — posts a plain-text message to the #music channel
- `getAppState(key)` / `setAppState(key, value)` — read/write `app_state` table

All Slack post failures are caught and logged; they never throw.

**Step 1: Write the failing test**

Create `packages/server/src/lib/slack-notify.test.ts`:

```typescript
import { describe, expect, it } from "bun:test";
import db from "./db.js";
import { getAppState, setAppState } from "./slack-notify.js";

describe("app_state helpers", () => {
  it("returns null for unknown key", () => {
    expect(getAppState("nonexistent_key_xyz")).toBeNull();
  });

  it("stores and retrieves a value", () => {
    setAppState("test_key", "hello");
    expect(getAppState("test_key")).toBe("hello");
  });

  it("overwrites an existing value", () => {
    setAppState("test_key2", "first");
    setAppState("test_key2", "second");
    expect(getAppState("test_key2")).toBe("second");
  });
});
```

**Step 2: Run test to verify it fails**

Run: `bun test packages/server/src/lib/slack-notify.test.ts`
Expected: FAIL — module not found

**Step 3: Implement `slack-notify.ts`**

```typescript
// packages/server/src/lib/slack-notify.ts
import { SLACK_BOT_TOKEN, SLACK_MUSIC_CHANNEL_ID } from "./config.js";
import db from "./db.js";

const stmtGetState = db.prepare("SELECT value FROM app_state WHERE key = ?1");
const stmtSetState = db.prepare(
  "INSERT OR REPLACE INTO app_state (key, value) VALUES (?1, ?2)",
);

export function getAppState(key: string): string | null {
  const row = stmtGetState.get(key) as { value: string } | null;
  return row?.value ?? null;
}

export function setAppState(key: string, value: string): void {
  stmtSetState.run(key, value);
}

export async function postToMusic(text: string): Promise<void> {
  try {
    const res = await fetch("https://slack.com/api/chat.postMessage", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${SLACK_BOT_TOKEN}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        channel: SLACK_MUSIC_CHANNEL_ID,
        text,
      }),
    });
    if (!res.ok) {
      console.error(`[Slack] HTTP error posting message: ${res.status}`);
    } else {
      const json = (await res.json()) as { ok: boolean; error?: string };
      if (!json.ok) {
        console.error(`[Slack] API error: ${json.error}`);
      }
    }
  } catch (err) {
    console.error("[Slack] Failed to post message:", err);
  }
}
```

**Step 4: Run test to verify it passes**

Run: `bun test packages/server/src/lib/slack-notify.test.ts`
Expected: PASS (3 tests)

**Step 5: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 6: Commit**

```bash
git add packages/server/src/lib/slack-notify.ts packages/server/src/lib/slack-notify.test.ts
git commit -m "feat(slack): add postToMusic, getAppState, setAppState helpers"
```

---

## Task 3: Now Playing Change Detection

**Files:**
- Create: `packages/server/src/lib/now-playing.ts`
- Modify: `packages/server/src/lib/add-song.ts`
- Modify: `packages/server/src/routes/internal.ts` (vote toggle handler)

After every song add and every vote toggle, check if the rank #1 song has changed. If it has, post the "Now Playing" notification.

**Step 1: Write the failing test**

Create `packages/server/src/lib/now-playing.test.ts`:

```typescript
import { describe, expect, it, mock } from "bun:test";
import db from "./db.js";
import { setAppState, getAppState } from "./slack-notify.js";
import { checkNowPlaying } from "./now-playing.js";

// Seed helpers — reuse the db directly for speed
function seedUser(slackId: string, name: string): void {
  db.prepare(
    "INSERT OR IGNORE INTO users (slack_id, display_name) VALUES (?1, ?2)",
  ).run(slackId, name);
}

function seedSong(slackId: string, title: string, date: string): number {
  const row = db
    .prepare(
      `INSERT INTO songs (youtube_url, youtube_id, title, thumbnail_url, added_by, date)
       VALUES (?1, ?2, ?3, NULL, ?4, ?5) RETURNING id`,
    )
    .get(
      `https://youtube.com/watch?v=${crypto.randomUUID().slice(0, 11)}`,
      crypto.randomUUID().slice(0, 11),
      title,
      slackId,
      date,
    ) as { id: number };
  return row.id;
}

describe("checkNowPlaying", () => {
  const today = new Date().toISOString().slice(0, 10);

  it("sets now_playing_id when no previous state exists", async () => {
    const userId = `U-np-${crypto.randomUUID()}`;
    seedUser(userId, "Alice");
    const songId = seedSong(userId, "Song A", today);
    setAppState("now_playing_id", ""); // clear state

    // No votes yet; song is still #1 by default (only song)
    let posted = "";
    await checkNowPlaying(async (text) => { posted = text; });

    expect(getAppState("now_playing_id")).toBe(String(songId));
    expect(posted).toContain("Now Playing");
    expect(posted).toContain("Song A");
  });

  it("does not post when top song has not changed", async () => {
    const userId = `U-np2-${crypto.randomUUID()}`;
    seedUser(userId, "Bob");
    const songId = seedSong(userId, "Song B", today);
    setAppState("now_playing_id", String(songId));

    let postCount = 0;
    await checkNowPlaying(async (_text) => { postCount++; });

    expect(postCount).toBe(0);
  });
});
```

**Step 2: Run test to verify it fails**

Run: `bun test packages/server/src/lib/now-playing.test.ts`
Expected: FAIL — module not found

**Step 3: Implement `now-playing.ts`**

```typescript
// packages/server/src/lib/now-playing.ts
import { getRankedSongs } from "./broadcast.js";
import { getAppState, postToMusic, setAppState } from "./slack-notify.js";

export async function checkNowPlaying(
  poster: (text: string) => Promise<void> = postToMusic,
): Promise<void> {
  const ranked = getRankedSongs();
  if (ranked.length === 0) return;

  const top = ranked[0];
  const previousId = getAppState("now_playing_id");

  if (String(top.id) === previousId) return;

  setAppState("now_playing_id", String(top.id));

  // Fetch submitter display name
  const text = `🎵 Now Playing: *${top.title}* — added by @${top.added_by}`;
  await poster(text);
}
```

> **Note:** `getRankedSongs()` returns `RankedSong[]`. The `added_by` field is a Slack ID (e.g., `U012ABC`). The task spec uses `@{user_name}` but we only store `added_by` (slack_id) in `songs`. We need the display name — add a DB query.

**Step 3 (revised): `now-playing.ts` with display name lookup**

```typescript
// packages/server/src/lib/now-playing.ts
import db from "./db.js";
import { getRankedSongs } from "./broadcast.js";
import { getAppState, postToMusic, setAppState } from "./slack-notify.js";

const stmtDisplayName = db.prepare(
  "SELECT display_name FROM users WHERE slack_id = ?1",
);

export async function checkNowPlaying(
  poster: (text: string) => Promise<void> = postToMusic,
): Promise<void> {
  const ranked = getRankedSongs();
  if (ranked.length === 0) return;

  const top = ranked[0];
  const previousId = getAppState("now_playing_id");

  if (String(top.id) === previousId) return;

  setAppState("now_playing_id", String(top.id));

  const nameRow = stmtDisplayName.get(top.added_by) as { display_name: string } | null;
  const displayName = nameRow?.display_name ?? top.added_by;
  const text = `🎵 Now Playing: *${top.title}* — added by @${displayName}`;
  await poster(text);
}
```

**Step 4: Update test to match display name**

Update `now-playing.test.ts` to check for the display name ("Alice") instead of the Slack ID in the posted text:

```typescript
expect(posted).toContain("Alice");
```

**Step 5: Run test to verify it passes**

Run: `bun test packages/server/src/lib/now-playing.test.ts`
Expected: PASS (2 tests)

**Step 6: Hook into `addSongCore`**

In `packages/server/src/lib/add-song.ts`, after `broadcastQueueUpdated(getRankedSongs())`, add:

```typescript
import { checkNowPlaying } from "./now-playing.js";

// ... at end of addSongCore, after broadcastQueueUpdated:
void checkNowPlaying();
```

Full diff area in `add-song.ts` (lines ~104-111):

```typescript
  awardPoints(slackId, POINTS_SONG_SUBMITTED, "song_submitted", String(song.id));
  checkAchievements("song_submitted", slackId);
  scheduleDebouncedLeaderboardBroadcast();

  broadcastSongAdded(song);
  broadcastQueueUpdated(getRankedSongs());
  void checkNowPlaying(); // <-- add this line

  return { success: true, song, todayCount: countRow.count + 1 };
```

**Step 7: Hook into vote toggle handler**

In `packages/server/src/routes/internal.ts`, find the `POST /votes/toggle` handler. After the final `broadcastQueueUpdated` call inside it, add:

```typescript
import { checkNowPlaying } from "../lib/now-playing.js";

// ... in the vote toggle handler, after broadcastQueueUpdated:
void checkNowPlaying();
```

Locate the toggle handler (around line 700). The existing pattern calls `scheduleDebouncedLeaderboardBroadcast()` and `broadcastQueueUpdated()`. Add `void checkNowPlaying()` at the end of the success path.

**Step 8: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 9: Commit**

```bash
git add packages/server/src/lib/now-playing.ts packages/server/src/lib/now-playing.test.ts \
        packages/server/src/lib/add-song.ts packages/server/src/routes/internal.ts
git commit -m "feat(slack): post Now Playing notification when rank #1 song changes"
```

---

## Task 4: Daily Summary and Reset Announcement

**Files:**
- Modify: `packages/server/src/lib/reset-scheduler.ts`

Extend `runDailyReset()` to:
1. Post the daily summary BEFORE archiving
2. Post the reset announcement AFTER archiving
3. Clear `now_playing_id` in app_state after the reset

**Step 1: Write the failing test**

Create `packages/server/src/lib/reset-notifications.test.ts`:

```typescript
import { describe, expect, it } from "bun:test";
import db from "./db.js";
import { buildDailySummary } from "./reset-scheduler.js";

function seedUser(slackId: string, name: string): void {
  db.prepare(
    "INSERT OR IGNORE INTO users (slack_id, display_name) VALUES (?1, ?2)",
  ).run(slackId, name);
}

function seedSong(slackId: string, title: string, date: string): number {
  const row = db
    .prepare(
      `INSERT INTO songs (youtube_url, youtube_id, title, thumbnail_url, added_by, date)
       VALUES (?1, ?2, ?3, NULL, ?4, ?5) RETURNING id`,
    )
    .get(
      `https://youtube.com/watch?v=${crypto.randomUUID().slice(0, 11)}`,
      crypto.randomUUID().slice(0, 11),
      title,
      slackId,
      date,
    ) as { id: number };
  return row.id;
}

function addVote(songId: number, voterId: string): void {
  db.prepare(
    "INSERT OR IGNORE INTO votes (song_id, user_id) VALUES (?1, ?2)",
  ).run(songId, voterId);
}

describe("buildDailySummary", () => {
  it("returns null when no songs today", () => {
    const result = buildDailySummary("1990-01-01");
    expect(result).toBeNull();
  });

  it("returns correct summary text with top song and most active user", () => {
    const date = `2099-01-${Math.floor(Math.random() * 28 + 1).toString().padStart(2, "0")}`;
    const aliceId = `U-summary-a-${crypto.randomUUID()}`;
    const bobId = `U-summary-b-${crypto.randomUUID()}`;
    const charlieId = `U-summary-c-${crypto.randomUUID()}`;
    seedUser(aliceId, "Alice");
    seedUser(bobId, "Bob");
    seedUser(charlieId, "Charlie");

    const song1 = seedSong(aliceId, "Top Song", date);
    const song2 = seedSong(aliceId, "Second Song", date);
    seedSong(bobId, "Bob Song", date);

    addVote(song1, bobId);
    addVote(song1, charlieId);
    addVote(song2, bobId);

    const text = buildDailySummary(date);
    expect(text).not.toBeNull();
    expect(text).toContain("Top Song");
    expect(text).toContain("2 votes");
    expect(text).toContain("3 songs");
    expect(text).toContain("Alice"); // most active (2 songs)
  });
});
```

**Step 2: Run test to verify it fails**

Run: `bun test packages/server/src/lib/reset-notifications.test.ts`
Expected: FAIL — `buildDailySummary` not exported

**Step 3: Add `buildDailySummary` and notification hooks to `reset-scheduler.ts`**

Add these imports at the top:

```typescript
import { postToMusic, setAppState } from "./slack-notify.js";
import { checkNowPlaying } from "./now-playing.js";
```

Add the summary builder (exported for testing) and update `runDailyReset`:

```typescript
type SummaryRow = {
  title: string;
  vote_count: number;
  added_by_name: string;
};

type ActiveUserRow = {
  display_name: string;
  song_count: number;
};

export function buildDailySummary(date: string): string | null {
  const topRow = db
    .prepare(
      `SELECT s.title, COUNT(v.user_id) AS vote_count, u.display_name AS added_by_name
       FROM songs s
       LEFT JOIN votes v ON v.song_id = s.id
       JOIN users u ON u.slack_id = s.added_by
       WHERE s.date = ?1 AND s.status = 'active'
       GROUP BY s.id
       ORDER BY vote_count DESC, s.created_at ASC
       LIMIT 1`,
    )
    .get(date) as SummaryRow | null;

  if (!topRow) return null;

  const totalRow = db
    .prepare(
      "SELECT COUNT(*) AS total FROM songs WHERE date = ?1 AND status = 'active'",
    )
    .get(date) as { total: number };

  const mostActiveRow = db
    .prepare(
      `SELECT u.display_name, COUNT(*) AS song_count
       FROM songs s
       JOIN users u ON u.slack_id = s.added_by
       WHERE s.date = ?1 AND s.status = 'active'
       GROUP BY s.added_by
       ORDER BY song_count DESC
       LIMIT 1`,
    )
    .get(date) as ActiveUserRow | null;

  const voteLabel = topRow.vote_count === 1 ? "1 vote" : `${topRow.vote_count} votes`;
  const totalLabel = `${totalRow.total} songs`;

  return [
    "📊 *Today's Recap*",
    `🏆 Top song: *${topRow.title}* with ${voteLabel} (added by @${topRow.added_by_name})`,
    `🎵 ${totalLabel} played today`,
    mostActiveRow
      ? `👑 Most active: @${mostActiveRow.display_name} (${mostActiveRow.song_count} songs added)`
      : null,
  ]
    .filter(Boolean)
    .join("\n");
}
```

Update `runDailyReset()` to call the new functions:

```typescript
function runDailyReset(): void {
  const today = todayHCM();

  // 1. Post daily summary BEFORE reset
  const summary = buildDailySummary(today);
  if (summary) {
    void postToMusic(summary);
  }

  // 2. Archive (existing logic)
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

  // 3. Update streaks and achievements (existing)
  updateStreaks(today);
  checkAchievements("daily_reset");

  const nowHCM = new Date().toLocaleDateString("en-US", {
    timeZone: HCM_TIMEZONE,
    weekday: "short",
  });
  if (nowHCM === "Mon") {
    checkAchievements("weekly_reset");
  }

  // 4. Post reset announcement AFTER archive
  void postToMusic(
    "🌅 Good morning! Today's playlist has been reset.\nAdd your songs for today with /add [youtube-url] 🎵",
  );

  // 5. Clear now_playing_id state
  setAppState("now_playing_id", "");
}
```

**Step 4: Run test to verify it passes**

Run: `bun test packages/server/src/lib/reset-notifications.test.ts`
Expected: PASS (2 tests)

**Step 5: Run all server tests**

Run: `bun test packages/server/src`
Expected: All passing

**Step 6: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 7: Commit**

```bash
git add packages/server/src/lib/reset-scheduler.ts packages/server/src/lib/reset-notifications.test.ts
git commit -m "feat(slack): post daily summary and reset announcement via runDailyReset"
```

---

## Task 5: Final Integration Check

**Files:**
- No new files — verify existing wiring is complete

**Step 1: Run all server tests**

Run: `bun test packages/server/src`
Expected: All tests pass with no failures

**Step 2: Full type-check and lint pass**

Run: `pnpm -r typecheck && pnpm lint`
Expected: Zero errors and zero warnings

**Step 3: Verify acceptance criteria**

Manually trace through the code to confirm:

- [ ] `checkNowPlaying()` is called in `addSongCore` (after `broadcastQueueUpdated`)
- [ ] `checkNowPlaying()` is called in the `POST /votes/toggle` handler (success path)
- [ ] `buildDailySummary()` is called in `runDailyReset()` before archiving
- [ ] Reset announcement posted after archiving in `runDailyReset()`
- [ ] `setAppState("now_playing_id", "")` is called at end of `runDailyReset()`
- [ ] `postToMusic()` wraps all Slack calls in try/catch (logs, never throws)
- [ ] `SLACK_BOT_TOKEN` and `SLACK_MUSIC_CHANNEL_ID` imported from `config.ts` (not `process.env` directly)
- [ ] No SQL interpolation in any new queries — all parameterized

**Step 4: Commit**

```bash
git add -p  # review any unstaged changes
git commit -m "feat(slack): complete Slack bot notifications integration"
```

---

## Summary of Files Changed

| File | Action |
|------|--------|
| `packages/server/src/lib/db-schema.ts` | Add `app_state` migration (V4) |
| `packages/server/src/lib/slack-notify.ts` | Create: `postToMusic`, `getAppState`, `setAppState` |
| `packages/server/src/lib/slack-notify.test.ts` | Create: tests for `getAppState`/`setAppState` |
| `packages/server/src/lib/now-playing.ts` | Create: `checkNowPlaying` with display name lookup |
| `packages/server/src/lib/now-playing.test.ts` | Create: tests for `checkNowPlaying` |
| `packages/server/src/lib/add-song.ts` | Add `void checkNowPlaying()` after queue broadcast |
| `packages/server/src/routes/internal.ts` | Add `void checkNowPlaying()` in vote toggle success path |
| `packages/server/src/lib/reset-scheduler.ts` | Add `buildDailySummary`, daily summary + reset announcement |
| `packages/server/src/lib/reset-notifications.test.ts` | Create: tests for `buildDailySummary` |
