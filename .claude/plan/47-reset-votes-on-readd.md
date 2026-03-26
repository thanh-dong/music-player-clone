# Reset Votes on Re-add Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** When a song is reactivated from a previous session (e.g. added from history), clear all stale votes so it re-enters the queue with exactly 1 vote — the submitter's auto-vote.

**Architecture:** One-line fix in `addSongCore` inside the `if (existing)` branch. Before the `INSERT OR IGNORE` auto-vote, delete all votes for the song. This mirrors the existing pattern in `mark-played`. No schema changes, no new routes, no frontend changes.

**Tech Stack:** bun:sqlite parameterized statements, TypeScript, Bun test runner.

---

### Task 1: Write a Failing Test

**Files:**
- Modify: `packages/server/src/lib/add-song.test.ts` (create if it doesn't exist)

**Step 1: Check if a test file already exists**

```bash
ls packages/server/src/lib/add-song.test.ts 2>/dev/null || echo "not found"
```

**Step 2: Read `add-song.ts` to understand the full function signature**

File: `packages/server/src/lib/add-song.ts`

Key things to note:
- `addSongCore(slackId: string, input: AddSongInput): Promise<AddSongResult>`
- `AddSongInput = { youtube_url: string; genre?: string }`
- The `if (existing)` branch runs when `youtube_id + date` already has a row (any status)
- After update, `INSERT OR IGNORE INTO votes (song_id, user_id)` inserts the auto-vote

**Step 3: Look at existing server tests to understand test setup**

Read any existing test file in `packages/server/src/` to understand:
- How the test DB is initialized (each test file gets its own temp SQLite)
- How to seed the DB with users/songs before calling `addSongCore`
- Import paths and patterns used

Example: `packages/server/src/routes/internal/votes.test.ts` or similar.

**Step 4: Write the failing test**

Create or append to `packages/server/src/lib/add-song.test.ts`:

```typescript
import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import db from "./db.js";
import { addSongCore } from "./add-song.js";

// Minimal DB seed helpers
function seedUser(slackId: string, isAdmin = 0) {
  db.prepare(
    `INSERT OR IGNORE INTO users (slack_id, display_name, avatar_url, is_admin)
     VALUES (?1, ?2, ?3, ?4)`,
  ).run(slackId, "Test User", null, isAdmin);
}

function seedSong(overrides: {
  youtube_id: string;
  date: string;
  added_by: string;
  status?: string;
  played?: number;
}): number {
  const row = db
    .prepare(
      `INSERT INTO songs (youtube_url, youtube_id, title, thumbnail_url, added_by, date, status, played)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
       RETURNING id`,
    )
    .get(
      `https://youtube.com/watch?v=${overrides.youtube_id}`,
      overrides.youtube_id,
      "Old Title",
      null,
      overrides.added_by,
      overrides.date,
      overrides.status ?? "removed",
      overrides.played ?? 1,
    ) as { id: number };
  return row.id;
}

function seedVote(songId: number, userId: string) {
  db.prepare(
    `INSERT OR IGNORE INTO votes (song_id, user_id) VALUES (?1, ?2)`,
  ).run(songId, userId);
}

function getVoteCount(songId: number): number {
  const row = db
    .prepare(`SELECT COUNT(*) as count FROM votes WHERE song_id = ?1`)
    .get(songId) as { count: number };
  return row.count;
}

describe("addSongCore — vote reset on reactivation", () => {
  const TODAY = new Date().toISOString().slice(0, 10); // YYYY-MM-DD (good enough for tests)
  const SUBMITTER = "U_SUBMITTER";
  const VOTER_1 = "U_VOTER1";
  const VOTER_2 = "U_VOTER2";
  const YT_ID = "dQw4w9WgXcQ"; // stable test ID

  beforeEach(() => {
    // Seed users
    seedUser(SUBMITTER);
    seedUser(VOTER_1);
    seedUser(VOTER_2);
  });

  afterEach(() => {
    // Clean up so tests don't bleed into each other
    db.prepare("DELETE FROM votes").run();
    db.prepare("DELETE FROM songs WHERE youtube_id = ?1").run(YT_ID);
    db.prepare("DELETE FROM point_events").run();
  });

  it("resets vote count to 1 when reactivating a song that had stale votes", async () => {
    // Arrange: seed a removed song with 3 stale votes (submitter + 2 others)
    const songId = seedSong({ youtube_id: YT_ID, date: TODAY, added_by: VOTER_1, status: "removed", played: 1 });
    seedVote(songId, VOTER_1);
    seedVote(songId, VOTER_2);
    seedVote(songId, SUBMITTER);
    expect(getVoteCount(songId)).toBe(3);

    // Act: re-add the song (SUBMITTER adds it)
    const result = await addSongCore(SUBMITTER, {
      youtube_url: `https://youtube.com/watch?v=${YT_ID}`,
    });

    // Assert
    expect(result.success).toBe(true);
    if (!result.success) throw new Error("Expected success");
    expect(getVoteCount(result.song.id)).toBe(1);
  });

  it("vote belongs to the current submitter after reactivation", async () => {
    // Arrange: seed a removed song previously owned by VOTER_1
    const songId = seedSong({ youtube_id: YT_ID, date: TODAY, added_by: VOTER_1, status: "removed", played: 1 });
    seedVote(songId, VOTER_1);
    seedVote(songId, VOTER_2);

    // Act: SUBMITTER re-adds it
    const result = await addSongCore(SUBMITTER, {
      youtube_url: `https://youtube.com/watch?v=${YT_ID}`,
    });

    expect(result.success).toBe(true);
    if (!result.success) throw new Error("Expected success");

    // Only SUBMITTER's vote should exist
    const vote = db
      .prepare(`SELECT user_id FROM votes WHERE song_id = ?1`)
      .all(result.song.id) as { user_id: string }[];
    expect(vote).toHaveLength(1);
    expect(vote[0].user_id).toBe(SUBMITTER);
  });

  it("fresh song add (no prior record) still starts at 1 vote", async () => {
    // Act: add a brand new song (no existing row)
    const FRESH_ID = "AAAAAAAAAAA"; // 11-char ID not seeded
    db.prepare("DELETE FROM songs WHERE youtube_id = ?1").run(FRESH_ID);

    const result = await addSongCore(SUBMITTER, {
      youtube_url: `https://youtube.com/watch?v=${FRESH_ID}`,
    });

    expect(result.success).toBe(true);
    if (!result.success) throw new Error("Expected success");
    expect(getVoteCount(result.song.id)).toBe(1);

    // Cleanup
    db.prepare("DELETE FROM votes WHERE song_id = ?1").run(result.song.id);
    db.prepare("DELETE FROM songs WHERE id = ?1").run(result.song.id);
  });
});
```

**Step 5: Run to verify the test fails**

```bash
pnpm test:server packages/server/src/lib/add-song.test.ts
```

Expected: The first two tests fail with vote count being > 1 (stale votes not cleared). Third test passes. The error message should say something like `Expected 1, received 3`.

> **Note:** `addSongCore` calls `fetchVideoMetadata` which hits the YouTube API. In a test environment with no `YOUTUBE_API_KEY`, it falls back to oEmbed. If oEmbed also fails for the test IDs, you may need to mock `fetchVideoMetadata`. Check if existing tests mock it, and follow the same pattern.

---

### Task 2: Implement the Fix

**Files:**
- Modify: `packages/server/src/lib/add-song.ts`

**Step 1: Read the current `if (existing)` branch**

File: `packages/server/src/lib/add-song.ts`, lines 116–160 (approximate).

Locate this block:

```typescript
if (existing) {
  // Reactivate the removed/suspended row instead of inserting a new one
  song = db
    .prepare(
      `UPDATE songs
       SET status = 'active', added_by = ?1, title = ?2, thumbnail_url = ?3,
           genre = ?4, duration_seconds = ?5, played = 0, sort_position = NULL
       WHERE id = ?6
       RETURNING *`,
    )
    .get(
      slackId,
      title,
      thumbnailUrl,
      detectedGenre,
      metadata.duration_seconds,
      existing.id,
    ) as Song;
} else {
```

**Step 2: Add the vote-clearing line**

After the `.get(...)` call (which sets `song`), and before the `INSERT OR IGNORE INTO votes` line that follows the `if/else` block, add:

```typescript
  // Clear stale votes so the reactivated song re-enters with a fresh count of 1
  db.prepare("DELETE FROM votes WHERE song_id = ?1").run(song.id);
```

The full updated `if (existing)` block should look like:

```typescript
if (existing) {
  // Reactivate the removed/suspended row instead of inserting a new one
  // (UNIQUE constraint on youtube_id + date prevents a second INSERT)
  song = db
    .prepare(
      `UPDATE songs
       SET status = 'active', added_by = ?1, title = ?2, thumbnail_url = ?3,
           genre = ?4, duration_seconds = ?5, played = 0, sort_position = NULL
       WHERE id = ?6
       RETURNING *`,
    )
    .get(
      slackId,
      title,
      thumbnailUrl,
      detectedGenre,
      metadata.duration_seconds,
      existing.id,
    ) as Song;
  // Clear stale votes so the reactivated song re-enters with a fresh count of 1
  db.prepare("DELETE FROM votes WHERE song_id = ?1").run(song.id);
} else {
```

**Step 3: Verify the rest of the function is unchanged**

The auto-vote line below the `if/else` block should remain as-is:

```typescript
// Auto-vote: submitter implicitly votes for their own song (no points awarded)
// Use INSERT OR IGNORE in case a vote already exists (reactivated song)
db.prepare("INSERT OR IGNORE INTO votes (song_id, user_id) VALUES (?1, ?2)").run(
  song.id,
  slackId,
);
```

The comment "in case a vote already exists (reactivated song)" is now obsolete — after our fix, there never will be a pre-existing vote at this point. You may update the comment to:

```typescript
// Auto-vote: submitter implicitly votes for their own song (no points awarded)
db.prepare("INSERT OR IGNORE INTO votes (song_id, user_id) VALUES (?1, ?2)").run(
  song.id,
  slackId,
);
```

---

### Task 3: Run Tests and Verify

**Step 1: Run the new tests**

```bash
pnpm test:server packages/server/src/lib/add-song.test.ts
```

Expected: All 3 tests pass.

**Step 2: Run the full server test suite**

```bash
pnpm test:server
```

Expected: All existing tests still pass. No regressions.

**Step 3: Type-check and lint**

```bash
pnpm -r typecheck && pnpm lint
```

Expected: No errors. If lint auto-fixable issues appear, run `pnpm lint:fix`.

**Step 4: Validate against checklist**

- [x] SQL query uses parameterized prepared statement (`?1` placeholder)
- [x] No `any` type introduced
- [x] No new imports needed (already using `db` from `./db.js`)
- [x] Module boundaries respected (server-only change)
- [x] No magic numbers introduced

---

### Task 4: Commit

**Step 1: Stage only the changed files**

```bash
git add packages/server/src/lib/add-song.ts
git add packages/server/src/lib/add-song.test.ts
```

**Step 2: Commit**

```bash
git commit -m "fix: clear stale votes when reactivating a song from history"
```

---

## Summary

| File | Change |
|---|---|
| `packages/server/src/lib/add-song.ts` | Add `DELETE FROM votes` before auto-vote in `if (existing)` branch |
| `packages/server/src/lib/add-song.test.ts` | New tests verifying vote count = 1 after reactivation |

No frontend changes needed. No schema migrations needed. No new routes.
