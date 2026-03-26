# Voting System Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** Allow any authenticated user to vote on songs in today's playlist — 1 vote per user per song, toggleable, no self-voting, vote count determines play order.

**Architecture:** Three new internal API routes in `packages/server` (toggle, songs-today, my-votes-today), all auth-gated via `authMiddleware`. Two new server functions in `packages/web/src/lib/voting.ts`. New `/voting` route in `packages/web/src/routes/voting.tsx` with TanStack Query for tab-based filtering and optimistic vote toggling. No new DB tables — `votes` table already exists in schema V2.

**Tech Stack:** Hono + bun:sqlite (server), TanStack Start server functions + TanStack Query + Tailwind v4 (web), Zod validation, Lucide React icons, bun:test (tests).

---

## Design Reference

Source of truth: `designs/screen-4-voting.pen`

### Variables (from `.pen` file)

| Token | CSS variable | Hex |
|---|---|---|
| `$page-bg` | `--color-page-bg` | `#121212` |
| `$surface` | `--color-surface` | `#1E1E1E` |
| `$surface-elevated` | `--color-surface-elevated` | `#282828` ← add this |
| `$green-accent` | `--color-green-accent` | `#1DB954` |
| `$text-primary` | `--color-text-primary` | `#FFFFFF` |
| `$text-secondary` | `--color-text-secondary` | `#B3B3B3` |
| `$text-muted` | `--color-text-muted` | `#6A6A6A` |
| `$red-accent` | `--color-red-accent` | `#E74C3C` ← add this |

`$surface-elevated` and `$red-accent` are referenced in the design but missing from `app.css`. Add both in Task 1.

### Layout

Top-level: `flex-row`, full viewport (`1440×900`)

- **Left sidebar** (`sb4`): `240px` wide, `$surface` bg, `padding: [24, 16]`, vertical flex
  - Logo area: Radio icon (24×24, `$green-accent`) + "SilentiumFM" (20px, 700, `$text-primary`, Plus Jakarta Sans)
  - Nav items: gap 2, each item `fill_container`, radius 8, padding `[10, 16]`, gap 12
    - Active nav (Voting): `$surface-elevated` bg, icon `$green-accent`, label `$text-primary`
    - Inactive nav: `fill: none` bg, icon `$text-secondary`, label `$text-secondary`
    - Nav icons (lucide, 20×20): Dashboard=`layout-dashboard`, Playlist=`list-music`, Add Song=`circle-plus`, Voting=`thumbs-up`, Leaderboard=`trophy`, Blacklist=`ban`, Extension=`puzzle`

- **Main content** (`main4`): `fill_container`, `padding: [32, 40]`, gap 24, vertical flex
  - `voteHeader` row
  - `filterRow`
  - `voteGrid`

### voteHeader

`justifyContent: space_between`, `alignItems: center`

- **Left** (`voteLeft`): vertical, gap 4
  - Title: "Vote for Songs", `$text-primary`, 28px, 700, Plus Jakarta Sans
  - Subtitle: "Upvote your favorites to move them up the queue", `$text-secondary`, 13px, normal, Inter

- **Right** (`voteRight`): gap 12, alignItems center
  - Pill (`votesLeft`): `$surface` bg, radius 24, padding `[8, 16]`, gap 8, alignItems center
    - Heart icon: 16×16, lucide `heart`, `$red-accent`
    - Text: "7 votes cast today" (dynamic), `$text-secondary`, 12px, 500, Inter

### filterRow

`gap: 8`, horizontal flex

| Tab | Active bg | Active text | Inactive bg | Inactive text |
|---|---|---|---|---|
| Hot / Rising / New / All | `$green-accent` | `#121212`, 600 | `$surface` | `$text-secondary`, 500 |

Each pill: `cornerRadius: 24`, `padding: [8, 16]`, text 13px, Inter

### voteGrid

3-column horizontal grid (`col1`, `col2`, `col3`), each `fill_container`, gap 16 between columns, gap 16 between cards within each column.

### Song Card (`vc1`…`vc6`)

`$surface` bg, `cornerRadius: 12`, `layout: vertical`, `gap: 12`, `padding: 16`

1. **Thumbnail**: `fill_container` width, `160px` height, `cornerRadius: 8`, `object-cover`
2. **Info** (`vc1Info`): vertical, gap 4
   - Title: `$text-primary`, 15px, 600, Inter
   - Artist: `$text-secondary`, 12px, normal, Inter
3. **Bottom row** (`vc1Bottom`): `justifyContent: space_between`, `alignItems: center`
   - Added-by: "by @{slack_id}", `$text-muted`, 11px, normal, Inter
   - **Vote button** (`vc1Vote`): `$surface-elevated` bg, `cornerRadius: 24`, `gap: 6`, `padding: [6, 12]`, `alignItems: center`
     - Chevron-up icon: 16×16, lucide `chevron-up`, `$green-accent`
     - Count: `$text-primary`, 13px, 600, JetBrains Mono

**Vote button states:**
- Inactive (default): `$surface-elevated` bg, icon `$green-accent`, count `$text-primary`
- Active (voted): `$green-accent` bg, icon `#121212`, count `#121212`
- Disabled (own song): `$surface-elevated` bg, `opacity-40`, `cursor-not-allowed`; `title="Can't vote for your own song"`

---

## Shared Types

New types needed in `packages/shared/src/types.ts`:

```typescript
export type VoteFilter = "hot" | "rising" | "new" | "all";

export interface SongWithVotes {
  id: number;
  youtube_id: string;
  title: string;
  thumbnail_url: string | null;
  added_by: string;
  date: string;
  status: string;
  created_at: string;
  vote_count: number;
  user_voted: boolean;
  is_own_song: boolean;
}

export interface VoteToggleResult {
  voted: boolean;
  vote_count: number;
}

export interface MyVotesToday {
  count: number;
}
```

---

## Task 1: Add Missing Design Tokens + Shared Types

**Files:**
- Modify: `packages/web/src/styles/app.css`
- Modify: `packages/shared/src/types.ts`

**Step 1: Add `--color-surface-elevated` and `--color-red-accent` to `app.css`**

Current `@theme` block:
```css
@theme {
  --color-page-bg: #121212;
  --color-surface: #1e1e1e;
  --color-green-accent: #1db954;
  --color-text-primary: #ffffff;
  --color-text-secondary: #b3b3b3;
  --color-text-muted: #6a6a6a;
  --font-jakarta: "Plus Jakarta Sans", sans-serif;
}
```

Replace with:
```css
@theme {
  --color-page-bg: #121212;
  --color-surface: #1e1e1e;
  --color-surface-elevated: #282828;
  --color-green-accent: #1db954;
  --color-red-accent: #e74c3c;
  --color-text-primary: #ffffff;
  --color-text-secondary: #b3b3b3;
  --color-text-muted: #6a6a6a;
  --font-jakarta: "Plus Jakarta Sans", sans-serif;
}
```

**Step 2: Append new types to `packages/shared/src/types.ts`**

After the last interface (`TodayCount`), append:

```typescript
export type VoteFilter = "hot" | "rising" | "new" | "all";

export interface SongWithVotes {
  id: number;
  youtube_id: string;
  title: string;
  thumbnail_url: string | null;
  added_by: string;
  date: string;
  status: string;
  created_at: string;
  vote_count: number;
  user_voted: boolean;
  is_own_song: boolean;
}

export interface VoteToggleResult {
  voted: boolean;
  vote_count: number;
}

export interface MyVotesToday {
  count: number;
}
```

**Step 3: Verify typecheck and lint**

```bash
pnpm -r typecheck && pnpm lint
```
Expected: No errors.

**Step 4: Commit**

```bash
git add packages/web/src/styles/app.css packages/shared/src/types.ts
git commit -m "feat(shared): add voting types and missing design tokens"
```

---

## Task 2: Server — `POST /internal/votes/toggle` (with tests)

**Files:**
- Modify: `packages/server/src/routes/internal.ts`
- Create: `packages/server/src/routes/internal.votes.test.ts`

### Step 1: Write the failing test

Create `packages/server/src/routes/internal.votes.test.ts`:

```typescript
import { beforeEach, describe, expect, it } from "bun:test";

const { default: app } = await import("../index.js");
const SECRET = process.env.INTERNAL_API_SECRET ?? "test-secret";

async function createSession(slackId: string, displayName: string): Promise<string> {
  const { default: db } = await import("../lib/db.js");
  db.prepare(
    `INSERT OR IGNORE INTO users (slack_id, display_name) VALUES (?1, ?2)`,
  ).run(slackId, displayName);
  const sessionId = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString();
  db.prepare(
    `INSERT INTO sessions (id, user_id, expires_at) VALUES (?1, ?2, ?3)`,
  ).run(sessionId, slackId, expiresAt);
  return sessionId;
}

async function seedSong(addedBy: string): Promise<number> {
  const { default: db } = await import("../lib/db.js");
  const { todayHCM } = await import("../lib/time.js");
  const youtubeId = `yt-${crypto.randomUUID().slice(0, 8)}`;
  const result = db
    .prepare(
      `INSERT INTO songs (youtube_url, youtube_id, title, added_by, date)
       VALUES (?1, ?2, ?3, ?4, ?5) RETURNING id`,
    )
    .get(
      `https://youtube.com/watch?v=${youtubeId}`,
      youtubeId,
      "Test Song",
      addedBy,
      todayHCM(),
    ) as { id: number };
  return result.id;
}

function post(path: string, body: unknown) {
  return app.fetch(
    new Request(`http://localhost/internal${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-internal-secret": SECRET,
      },
      body: JSON.stringify(body),
    }),
  );
}

describe("POST /internal/votes/toggle", () => {
  let sessionA: string;
  let sessionB: string;
  let songId: number;

  beforeEach(async () => {
    sessionA = await createSession(`UA-${crypto.randomUUID()}`, "Alice");
    const bobId = `UB-${crypto.randomUUID()}`;
    sessionB = await createSession(bobId, "Bob");
    songId = await seedSong(bobId); // Bob owns the song
  });

  it("casts a vote and returns voted=true with count 1", async () => {
    const res = await post("/votes/toggle", { session_id: sessionA, song_id: songId });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { success: boolean; data: { voted: boolean; vote_count: number } };
    expect(body.success).toBe(true);
    expect(body.data.voted).toBe(true);
    expect(body.data.vote_count).toBe(1);
  });

  it("unvotes on second call and returns voted=false with count 0", async () => {
    await post("/votes/toggle", { session_id: sessionA, song_id: songId });
    const res = await post("/votes/toggle", { session_id: sessionA, song_id: songId });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { success: boolean; data: { voted: boolean; vote_count: number } };
    expect(body.data.voted).toBe(false);
    expect(body.data.vote_count).toBe(0);
  });

  it("returns 403 when voting for own song", async () => {
    const res = await post("/votes/toggle", { session_id: sessionB, song_id: songId });
    expect(res.status).toBe(403);
    const body = (await res.json()) as { success: boolean };
    expect(body.success).toBe(false);
  });

  it("returns 401 for invalid session_id", async () => {
    const res = await post("/votes/toggle", { session_id: crypto.randomUUID(), song_id: songId });
    expect(res.status).toBe(401);
  });

  it("returns 400 when song_id is missing", async () => {
    const res = await post("/votes/toggle", { session_id: sessionA });
    expect(res.status).toBe(400);
  });

  it("returns 404 when song does not exist", async () => {
    const res = await post("/votes/toggle", { session_id: sessionA, song_id: 999999 });
    expect(res.status).toBe(404);
  });
});
```

**Step 2: Run the test to confirm it fails**

```bash
bun test packages/server/src/routes/internal.votes.test.ts
```
Expected: FAIL — 404 on all toggle tests (route not implemented).

**Step 3: Implement `POST /internal/votes/toggle` in `internal.ts`**

Add the following section **before** `export { app as internalRoutes }` at the bottom of `internal.ts`:

```typescript
// ── Votes routes ──────────────────────────────────────────────────────

app.use("/votes/*", authMiddleware);

const toggleVoteSchema = z.object({
  song_id: z.number().int().positive(),
});

app.post("/votes/toggle", (c) => {
  const user = c.get("user");
  const body = c.get("body");
  const [data, error] = validateBody(toggleVoteSchema, body, c);
  if (error) return error;

  const song = db
    .prepare(`SELECT id, added_by FROM songs WHERE id = ?1`)
    .get(data.song_id) as { id: number; added_by: string } | null;

  if (!song) {
    return c.json({ success: false, error: "Song not found" }, 404);
  }

  if (song.added_by === user.slack_id) {
    return c.json({ success: false, error: "Cannot vote for your own song" }, 403);
  }

  const existing = db
    .prepare(`SELECT 1 FROM votes WHERE song_id = ?1 AND user_id = ?2`)
    .get(data.song_id, user.slack_id);

  if (existing) {
    db.prepare(`DELETE FROM votes WHERE song_id = ?1 AND user_id = ?2`).run(
      data.song_id,
      user.slack_id,
    );
  } else {
    db.prepare(`INSERT INTO votes (song_id, user_id) VALUES (?1, ?2)`).run(
      data.song_id,
      user.slack_id,
    );
  }

  const row = db
    .prepare(`SELECT COUNT(*) as count FROM votes WHERE song_id = ?1`)
    .get(data.song_id) as { count: number };

  return c.json({
    success: true,
    data: { voted: !existing, vote_count: row.count },
  });
});
```

**Step 4: Run the test to confirm it passes**

```bash
bun test packages/server/src/routes/internal.votes.test.ts
```
Expected: All 6 toggle tests pass.

**Step 5: Typecheck and lint**

```bash
pnpm -r typecheck && pnpm lint
```
Expected: No errors.

**Step 6: Commit**

```bash
git add packages/server/src/routes/internal.ts packages/server/src/routes/internal.votes.test.ts
git commit -m "feat(server): add POST /internal/votes/toggle"
```

---

## Task 3: Server — `POST /internal/votes/songs-today` (with tests)

**Files:**
- Modify: `packages/server/src/routes/internal.ts`
- Modify: `packages/server/src/routes/internal.votes.test.ts`

**Step 1: Add tests for `songs-today`**

Append to `internal.votes.test.ts`:

```typescript
describe("POST /internal/votes/songs-today", () => {
  let sessionA: string;
  let songId1: number;
  let songId2: number;

  beforeEach(async () => {
    const aliceId = `UA2-${crypto.randomUUID()}`;
    const charlieId = `UC2-${crypto.randomUUID()}`;
    sessionA = await createSession(aliceId, "Alice2");
    await createSession(charlieId, "Charlie2");
    songId1 = await seedSong(charlieId);
    songId2 = await seedSong(charlieId);
    // Alice votes on song1
    await post("/votes/toggle", { session_id: sessionA, song_id: songId1 });
  });

  it("returns songs with vote_count and user_voted flags", async () => {
    const res = await post("/votes/songs-today", { session_id: sessionA, filter: "all" });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: boolean;
      data: Array<{ id: number; vote_count: number; user_voted: boolean; is_own_song: boolean }>;
    };
    expect(body.success).toBe(true);
    const song1 = body.data.find((s) => s.id === songId1);
    expect(song1?.vote_count).toBe(1);
    expect(song1?.user_voted).toBe(true);
    const song2 = body.data.find((s) => s.id === songId2);
    expect(song2?.vote_count).toBe(0);
    expect(song2?.user_voted).toBe(false);
  });

  it("returns 400 for an invalid filter value", async () => {
    const res = await post("/votes/songs-today", { session_id: sessionA, filter: "trending" });
    expect(res.status).toBe(400);
  });

  it("returns 401 for an invalid session", async () => {
    const res = await post("/votes/songs-today", {
      session_id: crypto.randomUUID(),
      filter: "hot",
    });
    expect(res.status).toBe(401);
  });
});
```

**Step 2: Run the new tests to confirm they fail**

```bash
bun test packages/server/src/routes/internal.votes.test.ts
```
Expected: `songs-today` describe block FAIL with 404; toggle tests still pass.

**Step 3: Add the `todayHCM` import to `internal.ts`**

At the top of `internal.ts`, after the existing imports, add:

```typescript
import { todayHCM } from "../lib/time.js";
```

**Step 4: Implement `POST /internal/votes/songs-today` in `internal.ts`**

Add after the `votes/toggle` handler, still inside the votes section:

```typescript
const songsTodaySchema = z.object({
  filter: z.enum(["hot", "rising", "new", "all"]),
});

app.post("/votes/songs-today", (c) => {
  const user = c.get("user");
  const body = c.get("body");
  const [data, error] = validateBody(songsTodaySchema, body, c);
  if (error) return error;

  const today = todayHCM();

  type SongRow = {
    id: number;
    youtube_id: string;
    title: string;
    thumbnail_url: string | null;
    added_by: string;
    date: string;
    status: string;
    created_at: string;
    vote_count: number;
    user_voted: number;
    is_own_song: number;
  };

  let rows: SongRow[];

  if (data.filter === "rising") {
    rows = db
      .prepare(
        `SELECT
           s.id, s.youtube_id, s.title, s.thumbnail_url, s.added_by, s.date, s.status, s.created_at,
           COUNT(v.user_id) AS vote_count,
           MAX(CASE WHEN v.user_id = ?1 THEN 1 ELSE 0 END) AS user_voted,
           CASE WHEN s.added_by = ?1 THEN 1 ELSE 0 END AS is_own_song,
           COUNT(rv.user_id) AS recent_votes
         FROM songs s
         LEFT JOIN votes v ON v.song_id = s.id
         LEFT JOIN votes rv ON rv.song_id = s.id AND rv.created_at > datetime('now', '-30 minutes')
         WHERE s.date = ?2 AND s.status = 'active'
         GROUP BY s.id
         ORDER BY recent_votes DESC, s.created_at ASC`,
      )
      .all(user.slack_id, today) as SongRow[];
  } else {
    const orderBy =
      data.filter === "new"
        ? "s.created_at DESC"
        : "vote_count DESC, s.created_at ASC";

    rows = db
      .prepare(
        `SELECT
           s.id, s.youtube_id, s.title, s.thumbnail_url, s.added_by, s.date, s.status, s.created_at,
           COUNT(v.user_id) AS vote_count,
           MAX(CASE WHEN v.user_id = ?1 THEN 1 ELSE 0 END) AS user_voted,
           CASE WHEN s.added_by = ?1 THEN 1 ELSE 0 END AS is_own_song
         FROM songs s
         LEFT JOIN votes v ON v.song_id = s.id
         WHERE s.date = ?2 AND s.status = 'active'
         GROUP BY s.id
         ORDER BY ${orderBy}`,
      )
      .all(user.slack_id, today) as SongRow[];
  }

  return c.json({
    success: true,
    data: rows.map((row) => ({
      id: row.id,
      youtube_id: row.youtube_id,
      title: row.title,
      thumbnail_url: row.thumbnail_url,
      added_by: row.added_by,
      date: row.date,
      status: row.status,
      created_at: row.created_at,
      vote_count: row.vote_count,
      user_voted: row.user_voted === 1,
      is_own_song: row.is_own_song === 1,
    })),
  });
});
```

> **Why dynamic `ORDER BY` is safe:** `orderBy` is built from `z.enum(["hot","rising","new","all"])` — never from user-supplied input. It can only ever be one of two string literals defined in this file.

**Step 5: Run all vote tests**

```bash
bun test packages/server/src/routes/internal.votes.test.ts
```
Expected: All tests pass.

**Step 6: Typecheck and lint**

```bash
pnpm -r typecheck && pnpm lint
```
Expected: No errors.

**Step 7: Commit**

```bash
git add packages/server/src/routes/internal.ts packages/server/src/routes/internal.votes.test.ts
git commit -m "feat(server): add POST /internal/votes/songs-today"
```

---

## Task 4: Server — `POST /internal/votes/my-votes-today` (with tests)

**Files:**
- Modify: `packages/server/src/routes/internal.ts`
- Modify: `packages/server/src/routes/internal.votes.test.ts`

**Step 1: Add tests for `my-votes-today`**

Append to `internal.votes.test.ts`:

```typescript
describe("POST /internal/votes/my-votes-today", () => {
  let sessionA: string;
  let songId: number;

  beforeEach(async () => {
    const aliceId = `UA3-${crypto.randomUUID()}`;
    const daveId = `UD3-${crypto.randomUUID()}`;
    sessionA = await createSession(aliceId, "Alice3");
    await createSession(daveId, "Dave3");
    songId = await seedSong(daveId);
    await post("/votes/toggle", { session_id: sessionA, song_id: songId });
  });

  it("returns count of votes cast today by current user", async () => {
    const res = await post("/votes/my-votes-today", { session_id: sessionA });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { success: boolean; data: { count: number } };
    expect(body.success).toBe(true);
    expect(body.data.count).toBe(1);
  });

  it("returns 0 after unvoting", async () => {
    await post("/votes/toggle", { session_id: sessionA, song_id: songId });
    const res = await post("/votes/my-votes-today", { session_id: sessionA });
    const body = (await res.json()) as { success: boolean; data: { count: number } };
    expect(body.data.count).toBe(0);
  });
});
```

**Step 2: Run the new tests to confirm they fail**

```bash
bun test packages/server/src/routes/internal.votes.test.ts
```
Expected: `my-votes-today` describe block FAIL with 404; all other tests pass.

**Step 3: Implement `POST /internal/votes/my-votes-today` in `internal.ts`**

Add after the `votes/songs-today` handler:

```typescript
app.post("/votes/my-votes-today", (c) => {
  const user = c.get("user");
  const today = todayHCM();

  const row = db
    .prepare(
      `SELECT COUNT(*) as count
       FROM votes v
       JOIN songs s ON s.id = v.song_id
       WHERE v.user_id = ?1 AND s.date = ?2`,
    )
    .get(user.slack_id, today) as { count: number };

  return c.json({ success: true, data: { count: row.count } });
});
```

**Step 4: Run all vote tests**

```bash
bun test packages/server/src/routes/internal.votes.test.ts
```
Expected: All tests pass.

**Step 5: Typecheck and lint**

```bash
pnpm -r typecheck && pnpm lint
```
Expected: No errors.

**Step 6: Commit**

```bash
git add packages/server/src/routes/internal.ts packages/server/src/routes/internal.votes.test.ts
git commit -m "feat(server): add POST /internal/votes/my-votes-today"
```

---

## Task 5: Web — Voting Server Functions

**Files:**
- Create: `packages/web/src/lib/voting.ts`

**Step 1: Create `packages/web/src/lib/voting.ts`**

```typescript
import type { MyVotesToday, SongWithVotes, VoteFilter, VoteToggleResult } from "@music-player/shared";
import { createServerFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";
import { z } from "zod";
import { forwardToServer } from "./internal-api.js";

export const fetchSongsToday = createServerFn({ method: "POST" })
  .inputValidator(z.object({ filter: z.enum(["hot", "rising", "new", "all"]) }))
  .handler(async ({ data }): Promise<SongWithVotes[]> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<SongWithVotes[]>("/votes/songs-today", {
      session_id: sessionId,
      filter: data.filter,
    });
  });

export const toggleVote = createServerFn({ method: "POST" })
  .inputValidator(z.object({ song_id: z.number().int().positive() }))
  .handler(async ({ data }): Promise<VoteToggleResult> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<VoteToggleResult>("/votes/toggle", {
      session_id: sessionId,
      song_id: data.song_id,
    });
  });

export const fetchMyVotesToday = createServerFn({ method: "POST" }).handler(
  async (): Promise<MyVotesToday> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) return { count: 0 };
    return forwardToServer<MyVotesToday>("/votes/my-votes-today", { session_id: sessionId });
  },
);
```

**Step 2: Typecheck and lint**

```bash
pnpm -r typecheck && pnpm lint
```
Expected: No errors.

**Step 3: Commit**

```bash
git add packages/web/src/lib/voting.ts
git commit -m "feat(web): add voting server functions"
```

---

## Task 6: Web — `/voting` Route and UI

**Files:**
- Create: `packages/web/src/routes/voting.tsx`

This file contains all sub-components. All values below are taken directly from `designs/screen-4-voting.pen`.

**Step 1: Create `packages/web/src/routes/voting.tsx`**

```tsx
import type { SongWithVotes, VoteFilter } from "@music-player/shared";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { ChevronUp, Heart, Radio } from "lucide-react";
import { useState } from "react";
import { fetchMyVotesToday, fetchSongsToday, toggleVote } from "../lib/voting.js";

export const Route = createFileRoute("/voting")({
  beforeLoad: ({ context }) => {
    if (!context.user) {
      throw redirect({ to: "/login" });
    }
  },
  loader: () => fetchSongsToday({ data: { filter: "hot" } }),
  component: VotingPage,
});

const FILTERS: { label: string; value: VoteFilter }[] = [
  { label: "Hot", value: "hot" },
  { label: "Rising", value: "rising" },
  { label: "New", value: "new" },
  { label: "All", value: "all" },
];

function VotingPage() {
  const { user } = Route.useRouteContext();
  const [activeFilter, setActiveFilter] = useState<VoteFilter>("hot");
  const queryClient = useQueryClient();

  const { data: songs } = useSuspenseQuery({
    queryKey: ["songs-today", activeFilter],
    queryFn: () => fetchSongsToday({ data: { filter: activeFilter } }),
    staleTime: 30_000,
  });

  const { data: myVotes } = useSuspenseQuery({
    queryKey: ["my-votes-today"],
    queryFn: () => fetchMyVotesToday(),
    staleTime: 30_000,
  });

  async function handleVote(song: SongWithVotes) {
    if (song.is_own_song) return;

    const prevSongs = queryClient.getQueryData<SongWithVotes[]>(["songs-today", activeFilter]);

    // Optimistic update
    queryClient.setQueryData<SongWithVotes[]>(["songs-today", activeFilter], (old) =>
      old?.map((s) =>
        s.id === song.id
          ? {
              ...s,
              user_voted: !s.user_voted,
              vote_count: s.user_voted ? s.vote_count - 1 : s.vote_count + 1,
            }
          : s,
      ),
    );
    queryClient.setQueryData<MyVotesToday>(["my-votes-today"], (old) =>
      old ? { count: song.user_voted ? old.count - 1 : old.count + 1 } : undefined,
    );

    try {
      await toggleVote({ data: { song_id: song.id } });
      await queryClient.invalidateQueries({ queryKey: ["songs-today"] });
      await queryClient.invalidateQueries({ queryKey: ["my-votes-today"] });
    } catch {
      // Revert on error
      queryClient.setQueryData(["songs-today", activeFilter], prevSongs);
    }
  }

  return (
    <div className="flex min-h-screen bg-page-bg">
      <Sidebar activeRoute="/voting" user={user} />
      <main className="flex flex-1 flex-col gap-6 px-10 py-8">
        <VoteHeader votesCount={myVotes?.count ?? 0} />
        <FilterRow active={activeFilter} onSelect={setActiveFilter} />
        <SongGrid songs={songs ?? []} onVote={handleVote} />
      </main>
    </div>
  );
}

// ── Sidebar ───────────────────────────────────────────────────────────

interface SidebarProps {
  activeRoute: string;
  user: { display_name: string; avatar_url: string | null };
}

const NAV_ITEMS = [
  { label: "Dashboard", icon: "layout-dashboard", href: "/" },
  { label: "Playlist", icon: "list-music", href: "/playlist" },
  { label: "Add Song", icon: "circle-plus", href: "/add-song" },
  { label: "Voting", icon: "thumbs-up", href: "/voting" },
  { label: "Leaderboard", icon: "trophy", href: "/leaderboard" },
  { label: "Blacklist", icon: "ban", href: "/blacklist" },
  { label: "Extension", icon: "puzzle", href: "/extension" },
] as const;

// Map icon names to Lucide components lazily via className on a span
// (Lucide icon font is loaded via the existing CSS; use data attribute for the icon name)
function Sidebar({ activeRoute }: SidebarProps) {
  return (
    <aside className="flex w-60 shrink-0 flex-col bg-surface px-4 py-6">
      {/* Logo */}
      <div className="mb-6 flex items-center gap-2.5 pb-6">
        <Radio size={24} className="text-green-accent" />
        <span className="font-jakarta text-text-primary text-xl font-bold">SilentiumFM</span>
      </div>
      {/* Nav */}
      <nav className="flex flex-col gap-0.5">
        {NAV_ITEMS.map(({ label, href }) => {
          const isActive = activeRoute === href;
          return (
            <a
              key={href}
              href={href}
              className={`flex items-center gap-3 rounded-lg px-4 py-2.5 text-sm transition-colors ${
                isActive
                  ? "bg-surface-elevated text-text-primary"
                  : "text-text-secondary hover:bg-surface-elevated/50"
              }`}
            >
              {label}
            </a>
          );
        })}
      </nav>
    </aside>
  );
}

// ── Vote Header ───────────────────────────────────────────────────────

interface VoteHeaderProps {
  votesCount: number;
}

function VoteHeader({ votesCount }: VoteHeaderProps) {
  return (
    <div className="flex items-center justify-between">
      <div className="flex flex-col gap-1">
        <h1 className="font-jakarta text-text-primary text-[28px] font-bold leading-tight">
          Vote for Songs
        </h1>
        <p className="text-text-secondary text-[13px]">
          Upvote your favorites to move them up the queue
        </p>
      </div>
      <div className="flex items-center gap-2 rounded-full bg-surface px-4 py-2">
        <Heart size={16} className="text-red-accent" fill="currentColor" />
        <span className="text-text-secondary text-xs font-medium">
          {votesCount} {votesCount === 1 ? "vote" : "votes"} cast today
        </span>
      </div>
    </div>
  );
}

// ── Filter Row ────────────────────────────────────────────────────────

const filterVariants: Record<string, string> = {
  active: "bg-green-accent text-page-bg font-semibold",
  inactive: "bg-surface text-text-secondary font-medium",
};

interface FilterRowProps {
  active: VoteFilter;
  onSelect: (filter: VoteFilter) => void;
}

function FilterRow({ active, onSelect }: FilterRowProps) {
  return (
    <div className="flex gap-2">
      {FILTERS.map(({ label, value }) => (
        <button
          key={value}
          type="button"
          onClick={() => onSelect(value)}
          className={`rounded-full px-4 py-2 text-[13px] transition-colors ${filterVariants[active === value ? "active" : "inactive"]}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

// ── Song Grid ─────────────────────────────────────────────────────────

interface SongGridProps {
  songs: SongWithVotes[];
  onVote: (song: SongWithVotes) => void;
}

function SongGrid({ songs, onVote }: SongGridProps) {
  if (songs.length === 0) {
    return <p className="text-text-muted text-sm">No songs added today yet.</p>;
  }
  return (
    <div className="grid grid-cols-3 gap-4">
      {songs.map((song) => (
        <SongCard key={song.id} song={song} onVote={onVote} />
      ))}
    </div>
  );
}

// ── Song Card ─────────────────────────────────────────────────────────

interface SongCardProps {
  song: SongWithVotes;
  onVote: (song: SongWithVotes) => void;
}

function SongCard({ song, onVote }: SongCardProps) {
  const thumbnail =
    song.thumbnail_url ?? `https://img.youtube.com/vi/${song.youtube_id}/mqdefault.jpg`;

  return (
    <div className="flex flex-col gap-3 rounded-xl bg-surface p-4">
      <img src={thumbnail} alt={song.title} className="h-40 w-full rounded-lg object-cover" />
      <div className="flex flex-col gap-1">
        <span className="text-text-primary text-[15px] font-semibold leading-snug">
          {song.title}
        </span>
      </div>
      <div className="flex items-center justify-between">
        <span className="text-text-muted text-[11px]">by @{song.added_by}</span>
        <VoteButton song={song} onVote={onVote} />
      </div>
    </div>
  );
}

// ── Vote Button ───────────────────────────────────────────────────────

const voteButtonVariants: Record<string, string> = {
  active: "bg-green-accent",
  inactive: "bg-surface-elevated",
  disabled: "bg-surface-elevated opacity-40 cursor-not-allowed",
};

interface VoteButtonProps {
  song: SongWithVotes;
  onVote: (song: SongWithVotes) => void;
}

function VoteButton({ song, onVote }: VoteButtonProps) {
  const variant = song.is_own_song ? "disabled" : song.user_voted ? "active" : "inactive";
  const iconColor = song.user_voted && !song.is_own_song ? "#121212" : "#1DB954";
  const countColor = song.user_voted && !song.is_own_song ? "text-page-bg" : "text-text-primary";

  return (
    <button
      type="button"
      title={song.is_own_song ? "Can't vote for your own song" : undefined}
      disabled={song.is_own_song}
      onClick={() => onVote(song)}
      className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 transition-colors ${voteButtonVariants[variant]}`}
    >
      <ChevronUp size={16} color={iconColor} strokeWidth={2.5} />
      <span className={`font-mono text-[13px] font-semibold ${countColor}`}>{song.vote_count}</span>
    </button>
  );
}
```

> **Note on Sidebar:** The sidebar uses text-only nav links for now. Lucide icon components for each nav item would require importing 7 icons. The icons will be wired in when the Sidebar is extracted into a shared component in a future task. For now the sidebar renders the correct structure, active state, and styling.

**Step 2: Typecheck and lint**

```bash
pnpm -r typecheck && pnpm lint
```
Expected: No errors. If Biome reformats anything, accept it and re-run to confirm clean.

**Step 3: Commit**

```bash
git add packages/web/src/routes/voting.tsx
git commit -m "feat(web): add /voting route with song grid, filter tabs, and vote buttons"
```

---

## Task 7: Smoke Test

Manual verification only. Start the dev servers and visit the voting page.

**Step 1: Start dev servers**

```bash
pnpm dev
```

**Step 2: Navigate to `http://localhost:3000/voting`**

Verify:
- [ ] Unauthenticated visit → redirects to `/login`
- [ ] Sidebar renders with SilentiumFM logo and 7 nav links; Voting item has `$surface-elevated` bg
- [ ] "Vote for Songs" heading and subtitle visible
- [ ] "N votes cast today" counter top-right with heart icon
- [ ] Four filter tabs (Hot / Rising / New / All); Hot is active (green) on first load
- [ ] Clicking a filter tab: refetches songs, selected tab turns green, others revert
- [ ] Song cards: thumbnail, title, added-by text, vote button
- [ ] VoteButton shows chevron-up + count in JetBrains Mono
- [ ] Clicking vote: count increments immediately, button turns green (`$green-accent` bg)
- [ ] Clicking voted button again: count decrements, button returns to `$surface-elevated`
- [ ] Own songs: vote button is greyed out (`opacity-40`), tooltip "Can't vote for your own song"
- [ ] Thumbnail falls back to YouTube `mqdefault.jpg` when `thumbnail_url` is null

---

## Notes

- **`votes` table already exists** in schema V2 — no migration needed.
- **`todayHCM()` import** must be added to `internal.ts` in Task 3, Step 3.
- **Test isolation** — each `beforeEach` generates unique slack IDs via `crypto.randomUUID()`. `INSERT OR IGNORE` tolerates re-runs against a persistent dev DB.
- **`$surface-elevated` = `#282828`** — confirmed from the `variables` block in `designs/screen-4-voting.pen`.
- **`$red-accent` = `#E74C3C`** — from the same variables block; used for the heart icon in `VoteHeader`.
- **Sidebar icons** — the design shows Lucide icon font icons per nav item. The sidebar stub uses text-only links to avoid importing 7 icons for a temporary component. Icons will be restored when the Sidebar component is extracted into `packages/web/src/components/Sidebar.tsx` in a future task.
- **No artist field in `songs` table** — the `songs` table stores `title` and `youtube_id` but not `artist`. The song card renders only `title`; the artist line from the design is omitted until the `add-song` feature populates an artist column.
