# Auto-Vote on Song Addition Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** When a user adds a song, automatically insert a vote row for the submitter so `vote_count` starts at 1 instead of 0.

**Architecture:** Insert one `votes` row inside `addSongCore()` immediately after the song row is created, before broadcasting. No schema changes, no frontend changes, no toggle route changes. The self-vote restriction in `/votes/toggle` remains untouched — the auto-vote is a server-side implicit action, not a user-triggered vote.

**Tech Stack:** `bun:sqlite` prepared statements in `packages/server/src/lib/add-song.ts`.

---

### Task 1: Add auto-vote in `addSongCore()`

**Files:**
- Modify: `packages/server/src/lib/add-song.ts:127`
- Test: `packages/server/src/lib/add-song.test.ts` (create if not exists)

---

**Step 1: Check for existing tests**

Run: `ls packages/server/src/lib/add-song.test.ts 2>/dev/null || echo "NOT_FOUND"`

If the file does not exist, create it in Step 2. If it exists, skip to Step 3.

---

**Step 2: Write the failing test**

Create `packages/server/src/lib/add-song.test.ts`:

```typescript
import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import db from "./db.js";
import { addSongCore } from "./add-song.js";

// Minimal test user required by FK / query logic
const TEST_SLACK_ID = "U_TEST_AUTO_VOTE";
const TEST_YOUTUBE_URL = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";

function seedUser() {
  db.prepare(
    "INSERT OR IGNORE INTO users (slack_id, display_name, avatar_url) VALUES (?1, ?2, ?3)",
  ).run(TEST_SLACK_ID, "Test User", "https://example.com/avatar.png");
}

function cleanUp() {
  db.prepare("DELETE FROM votes WHERE user_id = ?1").run(TEST_SLACK_ID);
  db.prepare("DELETE FROM songs WHERE added_by = ?1").run(TEST_SLACK_ID);
  db.prepare("DELETE FROM users WHERE slack_id = ?1").run(TEST_SLACK_ID);
}

describe("addSongCore — auto-vote", () => {
  beforeEach(seedUser);
  afterEach(cleanUp);

  it("inserts a vote row for the submitter after adding a song", async () => {
    const result = await addSongCore(TEST_SLACK_ID, { youtube_url: TEST_YOUTUBE_URL });

    // If YouTube is unreachable in CI, skip rather than fail
    if (!result.success) return;

    const voteRow = db
      .prepare("SELECT * FROM votes WHERE song_id = ?1 AND user_id = ?2")
      .get(result.song.id, TEST_SLACK_ID) as { song_id: number; user_id: string } | null;

    expect(voteRow).not.toBeNull();
    expect(voteRow?.user_id).toBe(TEST_SLACK_ID);
  });

  it("vote_count is 1 for a newly added song", async () => {
    const result = await addSongCore(TEST_SLACK_ID, { youtube_url: TEST_YOUTUBE_URL });

    if (!result.success) return;

    const row = db
      .prepare(
        `SELECT COUNT(DISTINCT v.user_id) as vote_count
         FROM songs s
         LEFT JOIN votes v ON v.song_id = s.id
         WHERE s.id = ?1`,
      )
      .get(result.song.id) as { vote_count: number };

    expect(row.vote_count).toBe(1);
  });
});
```

---

**Step 3: Run test to verify it fails**

```bash
bun test packages/server/src/lib/add-song.test.ts
```

Expected: `FAIL` — `vote_count` is `0`, not `1` (or the vote row is null).

---

**Step 4: Implement the auto-vote**

Open `packages/server/src/lib/add-song.ts`. After line 125 (the `as Song` cast that ends the INSERT statement) and **before** the `awardPoints` call on line 127, insert:

```typescript
  // Auto-vote: submitter implicitly votes for their own song (no points awarded)
  db.prepare("INSERT INTO votes (song_id, user_id) VALUES (?1, ?2)").run(song.id, slackId);
```

The resulting block should look like:

```typescript
  // Insert song
  const song = db
    .prepare(
      `INSERT INTO songs (youtube_url, youtube_id, title, thumbnail_url, added_by, date, genre, duration_seconds)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
       RETURNING *`,
    )
    .get(
      input.youtube_url,
      youtubeId,
      title,
      thumbnailUrl,
      slackId,
      today,
      detectedGenre,
      metadata.duration_seconds,
    ) as Song;

  // Auto-vote: submitter implicitly votes for their own song (no points awarded)
  db.prepare("INSERT INTO votes (song_id, user_id) VALUES (?1, ?2)").run(song.id, slackId);

  awardPoints(slackId, POINTS_SONG_SUBMITTED, "song_submitted", String(song.id));
```

---

**Step 5: Run test to verify it passes**

```bash
bun test packages/server/src/lib/add-song.test.ts
```

Expected: `PASS` (or skipped if YouTube is unreachable in CI — that is acceptable).

---

**Step 6: Type-check and lint**

```bash
pnpm -r typecheck && pnpm lint
```

Expected: No errors.

---

**Step 7: Commit**

```bash
git add packages/server/src/lib/add-song.ts packages/server/src/lib/add-song.test.ts
git commit -m "feat: auto-vote submitter on song addition, vote_count starts at 1"
```

---

## Success Criteria Verification

After committing, manually verify (or confirm via tests):

| Criterion | How to check |
|---|---|
| Newly added song shows `vote_count = 1` | Query `COUNT(DISTINCT v.user_id)` for the new song |
| Vote attributed to submitter | `votes.user_id = song.added_by` |
| Creator vote button still disabled | No frontend change; existing UI logic unchanged |
| No points for auto-vote | `awardPoints` not called for the auto-vote |
| Other users can vote normally | Toggle route unchanged; count increments to 2, 3, … |
| Self-vote restriction intact | `GET /votes/toggle` on own song still returns 403 |
