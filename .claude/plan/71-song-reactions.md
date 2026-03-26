# Song Reactions (Emoji Responses) Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** Add real-time emoji reactions to songs — persistent DB storage, full emoji picker, Slack-style multiple reactions per user, floating animations on now-playing, and Socket.IO broadcasts.

**Architecture:** New `song_reactions` table (V18 migration) with composite PK `(song_id, user_id, emoji)`. Toggle route follows the vote pattern exactly. Reactions are included in existing playlist/now-playing responses (no separate query). Socket.IO broadcasts carry a `changed` field so clients know which emoji to animate without diffing. New `@emoji-mart/react` dependency for the picker.

**Tech Stack:** bun:sqlite (server), Hono routes, Socket.IO, TanStack Query + createServerFn (web), Framer Motion (floating animation), @emoji-mart/react (picker)

---

### Task 1: Shared Types and Constants

**Files:**
- Modify: `packages/shared/src/types.ts`
- Modify: `packages/shared/src/constants.ts`

**Step 1: Add types to `packages/shared/src/types.ts`**

Add after the `VoteToggleResult` interface (around line 139):

```typescript
export interface ReactionGroup {
  emoji: string;
  count: number;
  user_ids: string[];
}

export interface ReactionToggleResult {
  reacted: boolean;
  reactions: ReactionGroup[];
}

export interface ReactionsUpdatedPayload {
  song_id: number;
  reactions: ReactionGroup[];
  changed: {
    emoji: string;
    user_id: string;
    user_name: string;
    action: "added" | "removed";
  };
}
```

Add `REACTIONS_UPDATED` to the `SocketEvent` object (around line 458, before `} as const`):

```typescript
REACTIONS_UPDATED: "reactions:updated",
```

Add the event handler to `SocketEventMap` (around line 487, before the closing `}`):

```typescript
[SocketEvent.REACTIONS_UPDATED]: (payload: ReactionsUpdatedPayload) => void;
```

**Step 2: Add constant to `packages/shared/src/constants.ts`**

Add at the end of the file, before `DICEBEAR_BASE`:

```typescript
// ── Song Reactions ────────────────────────────────────────────────────
/** Maximum byte-length for a single emoji reaction (compound emojis like flags) */
export const REACTION_EMOJI_MAX_LENGTH = 32;
```

**Step 3: Type-check**

Run: `pnpm -r typecheck`
Expected: No errors

**Step 4: Commit**

```bash
git add packages/shared/src/types.ts packages/shared/src/constants.ts
git commit -m "feat(shared): add reaction types, socket event, and constants"
```

---

### Task 2: Database Migration V18

**Files:**
- Modify: `packages/server/src/lib/db-schema.ts`
- Test: `packages/server/src/routes/internal.reactions.test.ts` (created in Task 3)

**Step 1: Add SCHEMA_V18 constant**

Add after `SCHEMA_V17` (around line 200):

```typescript
const SCHEMA_V18 = `
  CREATE TABLE IF NOT EXISTS song_reactions (
    song_id    INTEGER NOT NULL REFERENCES songs(id),
    user_id    TEXT    NOT NULL REFERENCES users(slack_id),
    emoji      TEXT    NOT NULL,
    created_at TEXT    NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (song_id, user_id, emoji)
  );
`;
```

**Step 2: Add V18 migration block in `runMigrations()`**

Add after the V17 block (after line 313):

```typescript
  const v18 = db.prepare("SELECT version FROM _migrations WHERE version = 18").get();
  if (!v18) {
    db.exec(SCHEMA_V18);
    db.prepare("INSERT INTO _migrations (version) VALUES (18)").run();
  }
```

**Step 3: Verify migration runs**

Run: `pnpm test:server` (the existing schema test `db-schema.test.ts` exercises `runMigrations`)
Expected: PASS — no errors

**Step 4: Commit**

```bash
git add packages/server/src/lib/db-schema.ts
git commit -m "feat(server): add V18 migration for song_reactions table"
```

---

### Task 3: Server Route — Reactions Toggle + Get

**Files:**
- Create: `packages/server/src/routes/internal/reactions.ts`
- Modify: `packages/server/src/routes/internal/index.ts`
- Create: `packages/server/src/routes/internal/reactions.test.ts`

**Step 1: Write the failing test**

Create `packages/server/src/routes/internal/reactions.test.ts`:

```typescript
import { beforeEach, describe, expect, it, mock } from "bun:test";

mock.module("../../lib/stream-session.js", () => ({
  getCurrentStreamInfo: mock(() => null),
  getPausedStreamInfo: mock(() => null),
  isAudioPlaying: mock(() => false),
  isAudioProcessing: mock(() => false),
}));

mock.module("../../lib/slack-notify.js", () => ({
  getAppState: mock(() => null),
  postToMusic: mock(async () => {}),
  getDailySongLimit: mock(() => 3),
  getFlagThreshold: mock(() => 3),
}));

mock.module("../../lib/broadcast.js", () => ({
  broadcastQueueUpdated: mock(() => {}),
  broadcastReactionsUpdated: mock(() => {}),
  getRankedSongs: mock(() => []),
  scheduleDebouncedLeaderboardBroadcast: mock(() => {}),
}));

mock.module("../../lib/points.js", () => ({
  awardPoints: mock(() => {}),
}));

mock.module("../../lib/middleware.js", () => ({
  authMiddleware: mock(async (_c: unknown, next: () => Promise<void>) => {
    await next();
  }),
  adminMiddleware: mock(async (_c: unknown, next: () => Promise<void>) => {
    await next();
  }),
}));

const { Hono } = await import("hono");
const { reactionsRoutes } = await import("./reactions.js");
const { default: db } = await import("../../lib/db.js");
const { todayHCM } = await import("../../lib/time.js");

import type { AdminEnv } from "../../lib/middleware.js";

function createTestApp() {
  const app = new Hono<AdminEnv>();
  app.use("*", async (c, next) => {
    c.set("user", {
      slack_id: "U_REACTOR",
      display_name: "Reactor",
      avatar_url: null,
      email: null,
      is_admin: false,
      avatar_style: null,
      avatar_seed: null,
    });
    c.set("body", await c.req.json().catch(() => ({})));
    await next();
  });
  app.route("/reactions", reactionsRoutes);
  return app;
}

function insertTestUser(slackId: string, displayName: string): void {
  db.prepare(`INSERT OR IGNORE INTO users (slack_id, display_name) VALUES (?1, ?2)`).run(
    slackId,
    displayName,
  );
}

function insertTestSong(overrides: { added_by?: string } = {}): number {
  const today = todayHCM();
  const addedBy = overrides.added_by ?? "U_AUTHOR";
  insertTestUser(addedBy, "Author");
  const result = db
    .prepare(
      `INSERT INTO songs (youtube_id, title, added_by, date, status) VALUES (?1, ?2, ?3, ?4, 'active')`,
    )
    .run(`vid_${crypto.randomUUID().slice(0, 8)}`, "Test Song", addedBy, today);
  return Number(result.lastInsertRowid);
}

describe("POST /reactions/toggle", () => {
  let app: ReturnType<typeof createTestApp>;

  beforeEach(() => {
    insertTestUser("U_REACTOR", "Reactor");
    app = createTestApp();
  });

  it("adds a reaction and returns reacted: true", async () => {
    const songId = insertTestSong();
    const res = await app.request("/reactions/toggle", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ song_id: songId, emoji: "🔥" }),
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.reacted).toBe(true);
    expect(body.data.reactions).toEqual([
      { emoji: "🔥", count: 1, user_ids: ["U_REACTOR"] },
    ]);
  });

  it("removes a reaction on second toggle", async () => {
    const songId = insertTestSong();
    // Add
    await app.request("/reactions/toggle", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ song_id: songId, emoji: "🔥" }),
    });
    // Remove
    const res = await app.request("/reactions/toggle", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ song_id: songId, emoji: "🔥" }),
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.reacted).toBe(false);
    expect(body.data.reactions).toEqual([]);
  });

  it("allows multiple different emojis per user", async () => {
    const songId = insertTestSong();
    await app.request("/reactions/toggle", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ song_id: songId, emoji: "🔥" }),
    });
    const res = await app.request("/reactions/toggle", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ song_id: songId, emoji: "❤️" }),
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.reacted).toBe(true);
    expect(body.data.reactions.length).toBe(2);
  });

  it("returns 404 for non-existent song", async () => {
    const res = await app.request("/reactions/toggle", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ song_id: 99999, emoji: "🔥" }),
    });
    expect(res.status).toBe(404);
  });

  it("rejects emoji exceeding max length", async () => {
    const songId = insertTestSong();
    const longEmoji = "x".repeat(33);
    const res = await app.request("/reactions/toggle", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ song_id: songId, emoji: longEmoji }),
    });
    expect(res.status).toBe(400);
  });

  it("rejects empty emoji", async () => {
    const songId = insertTestSong();
    const res = await app.request("/reactions/toggle", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ song_id: songId, emoji: "" }),
    });
    expect(res.status).toBe(400);
  });
});

describe("POST /reactions/list", () => {
  let app: ReturnType<typeof createTestApp>;

  beforeEach(() => {
    insertTestUser("U_REACTOR", "Reactor");
    app = createTestApp();
  });

  it("returns grouped reactions for a song", async () => {
    const songId = insertTestSong();
    // Add reaction
    await app.request("/reactions/toggle", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ song_id: songId, emoji: "🔥" }),
    });
    const res = await app.request("/reactions/list", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ song_id: songId }),
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.reactions).toEqual([
      { emoji: "🔥", count: 1, user_ids: ["U_REACTOR"] },
    ]);
  });

  it("returns empty array for song with no reactions", async () => {
    const songId = insertTestSong();
    const res = await app.request("/reactions/list", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ song_id: songId }),
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.reactions).toEqual([]);
  });
});
```

**Step 2: Run test to verify it fails**

Run: `pnpm test:server -- packages/server/src/routes/internal/reactions.test.ts`
Expected: FAIL — cannot find `./reactions.js`

**Step 3: Write the route implementation**

Create `packages/server/src/routes/internal/reactions.ts`:

```typescript
import type { ReactionGroup } from "@music-player/shared";
import { REACTION_EMOJI_MAX_LENGTH, SocketEvent } from "@music-player/shared";
import { Hono } from "hono";
import { z } from "zod";
import db from "../../lib/db.js";
import { isDemoContext } from "../../lib/db.js";
import { io } from "../../lib/io.js";
import type { AdminEnv } from "../../lib/middleware.js";
import { authMiddleware } from "../../lib/middleware.js";
import { validateBody } from "../../lib/validate.js";

const app = new Hono<AdminEnv>();

// ── Reactions routes ──────────────────────────────────────────────────

app.use("/*", authMiddleware);

const toggleReactionSchema = z.object({
  song_id: z.number().int().positive(),
  emoji: z.string().min(1, "Emoji is required").max(REACTION_EMOJI_MAX_LENGTH, "Emoji too long"),
});

const listReactionsSchema = z.object({
  song_id: z.number().int().positive(),
});

function getReactionGroups(songId: number): ReactionGroup[] {
  type Row = { emoji: string; user_id: string };
  const rows = db
    .prepare(
      `SELECT emoji, user_id FROM song_reactions WHERE song_id = ?1 ORDER BY created_at ASC`,
    )
    .all(songId) as Row[];

  const groupMap = new Map<string, { count: number; user_ids: string[] }>();
  for (const row of rows) {
    const existing = groupMap.get(row.emoji);
    if (existing) {
      existing.count += 1;
      existing.user_ids.push(row.user_id);
    } else {
      groupMap.set(row.emoji, { count: 1, user_ids: [row.user_id] });
    }
  }

  return Array.from(groupMap.entries()).map(([emoji, data]) => ({
    emoji,
    count: data.count,
    user_ids: data.user_ids,
  }));
}

app.post("/toggle", (c) => {
  const user = c.get("user");
  const body = c.get("body");
  const [data, error] = validateBody(toggleReactionSchema, body, c);
  if (error) return error;

  const song = db
    .prepare(`SELECT id FROM songs WHERE id = ?1`)
    .get(data.song_id) as { id: number } | null;

  if (!song) {
    return c.json({ success: false, error: "Song not found" }, 404);
  }

  const existing = db
    .prepare(
      `SELECT 1 FROM song_reactions WHERE song_id = ?1 AND user_id = ?2 AND emoji = ?3`,
    )
    .get(data.song_id, user.slack_id, data.emoji) as { 1: number } | null;

  let reacted: boolean;

  if (existing) {
    db.prepare(
      `DELETE FROM song_reactions WHERE song_id = ?1 AND user_id = ?2 AND emoji = ?3`,
    ).run(data.song_id, user.slack_id, data.emoji);
    reacted = false;
  } else {
    db.prepare(
      `INSERT INTO song_reactions (song_id, user_id, emoji) VALUES (?1, ?2, ?3)`,
    ).run(data.song_id, user.slack_id, data.emoji);
    reacted = true;
  }

  const reactions = getReactionGroups(data.song_id);

  // Broadcast to all clients
  const payload = {
    song_id: data.song_id,
    reactions,
    changed: {
      emoji: data.emoji,
      user_id: user.slack_id,
      user_name: user.display_name,
      action: reacted ? ("added" as const) : ("removed" as const),
    },
  };

  if (isDemoContext()) {
    io.to("demo").emit(SocketEvent.REACTIONS_UPDATED, payload);
  } else {
    io.emit(SocketEvent.REACTIONS_UPDATED, payload);
  }

  return c.json({ success: true, data: { reacted, reactions } });
});

app.post("/list", (c) => {
  const body = c.get("body");
  const [data, error] = validateBody(listReactionsSchema, body, c);
  if (error) return error;

  const reactions = getReactionGroups(data.song_id);
  return c.json({ success: true, data: { reactions } });
});

export { app as reactionsRoutes };
```

**Step 4: Mount the route in `packages/server/src/routes/internal/index.ts`**

Add import (after the `votesRoutes` import, around line 21):

```typescript
import { reactionsRoutes } from "./reactions.js";
```

Add route mount (after `app.route("/votes", votesRoutes);`, around line 50):

```typescript
app.route("/reactions", reactionsRoutes);
```

**Step 5: Run tests to verify they pass**

Run: `pnpm test:server -- packages/server/src/routes/internal/reactions.test.ts`
Expected: All 6 tests PASS

**Step 6: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 7: Commit**

```bash
git add packages/server/src/routes/internal/reactions.ts packages/server/src/routes/internal/reactions.test.ts packages/server/src/routes/internal/index.ts
git commit -m "feat(server): add reactions toggle and list routes with tests"
```

---

### Task 4: Extend Playlist Response with Reactions

**Files:**
- Modify: `packages/shared/src/types.ts` (add `reactions` to `PlaylistSong`)
- Modify: `packages/server/src/routes/internal/playlist.ts`

**Step 1: Add `reactions` field to `PlaylistSong` type**

In `packages/shared/src/types.ts`, add to the `PlaylistSong` interface (around line 159, before the closing `}`):

```typescript
  reactions: ReactionGroup[];
```

**Step 2: Extend the playlist `/today` endpoint to include reactions**

In `packages/server/src/routes/internal/playlist.ts`, add the `getReactionGroups` import and query.

Add import at the top:

```typescript
import type { ReactionGroup } from "@music-player/shared";
```

After the main query returns `rows` and maps to `songs` (around line 84-93), add a function to batch-fetch reactions for all song IDs:

```typescript
function getReactionsForSongs(songIds: number[]): Map<number, ReactionGroup[]> {
  if (songIds.length === 0) return new Map();
  type Row = { song_id: number; emoji: string; user_id: string };
  const placeholders = songIds.map((_, i) => `?${i + 1}`).join(",");
  const rows = db
    .prepare(
      `SELECT song_id, emoji, user_id FROM song_reactions WHERE song_id IN (${placeholders}) ORDER BY created_at ASC`,
    )
    .all(...songIds) as Row[];

  const map = new Map<number, Map<string, { count: number; user_ids: string[] }>>();
  for (const row of rows) {
    if (!map.has(row.song_id)) map.set(row.song_id, new Map());
    const emojiMap = map.get(row.song_id)!;
    const existing = emojiMap.get(row.emoji);
    if (existing) {
      existing.count += 1;
      existing.user_ids.push(row.user_id);
    } else {
      emojiMap.set(row.emoji, { count: 1, user_ids: [row.user_id] });
    }
  }

  const result = new Map<number, ReactionGroup[]>();
  for (const [songId, emojiMap] of map) {
    result.set(
      songId,
      Array.from(emojiMap.entries()).map(([emoji, data]) => ({
        emoji,
        count: data.count,
        user_ids: data.user_ids,
      })),
    );
  }
  return result;
}
```

Then modify the song mapping to include reactions. Where songs are mapped from rows (around lines 84-93), change to:

```typescript
    const songIds = rows.map((r) => r.id);
    const reactionsMap = getReactionsForSongs(songIds);
    const songs: PlaylistSong[] = rows.map(
      ({ is_skipped: _, played, sort_position: _sp, ...row }, index) => ({
        ...row,
        rank: index + 1,
        played: played === 1,
        user_flagged: row.user_flagged === 1,
        user_voted: row.user_voted === 1,
        user_downvoted: row.user_downvoted === 1,
        reactions: reactionsMap.get(row.id) ?? [],
      }),
    );
```

Also add `reactions: []` to the fallback playlist songs mapping (around line 116-123):

```typescript
    const songs: PlaylistSong[] = snapshot.slice(0, FALLBACK_PLAYLIST_LIMIT).map((row, index) => ({
      ...row,
      rank: index + 1,
      played: true,
      user_flagged: false,
      user_voted: false,
      user_downvoted: false,
      reactions: [],
    }));
```

**Step 3: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors. If type errors appear in components consuming `PlaylistSong`, they will be fixed in Task 7.

**Step 4: Commit**

```bash
git add packages/shared/src/types.ts packages/server/src/routes/internal/playlist.ts
git commit -m "feat: include reactions in playlist response"
```

---

### Task 5: Web Server Functions for Reactions

**Files:**
- Create: `packages/web/src/lib/reactions.ts`

**Step 1: Create the server functions**

Create `packages/web/src/lib/reactions.ts`:

```typescript
import type { ReactionToggleResult } from "@music-player/shared";
import { createServerFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";
import { z } from "zod";
import { forwardToServer } from "./internal-api.js";

const toggleReactionInputSchema = z.object({
  song_id: z.number().int().positive(),
  emoji: z.string().min(1),
});

export const toggleReaction = createServerFn({ method: "POST" })
  .inputValidator(toggleReactionInputSchema)
  .handler(async ({ data }): Promise<ReactionToggleResult> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<ReactionToggleResult>("/reactions/toggle", {
      session_id: sessionId,
      song_id: data.song_id,
      emoji: data.emoji,
    });
  });
```

**Step 2: Type-check**

Run: `pnpm -r typecheck`
Expected: No errors

**Step 3: Commit**

```bash
git add packages/web/src/lib/reactions.ts
git commit -m "feat(web): add toggleReaction server function"
```

---

### Task 6: Install emoji-mart

**Files:**
- Modify: `packages/web/package.json`

**Step 1: Install the dependency**

Run: `cd /Users/dev/work/music-player && pnpm --filter @music-player/web add @emoji-mart/react @emoji-mart/data`

**Step 2: Verify install**

Run: `pnpm -r typecheck`
Expected: No errors

**Step 3: Commit**

```bash
git add packages/web/package.json pnpm-lock.yaml
git commit -m "chore(web): add @emoji-mart/react and @emoji-mart/data"
```

---

### Task 7: ReactionBar Component

**Files:**
- Create: `packages/web/src/components/ReactionBar.tsx`

This is the main display component — a horizontal row of emoji badges with counts, plus a `+` button to open the picker.

**Step 1: Create the component**

Create `packages/web/src/components/ReactionBar.tsx`:

```typescript
import type { ReactionGroup } from "@music-player/shared";
import { motion } from "framer-motion";
import { Plus } from "lucide-react";
import type { ReactNode } from "react";
import { memo, useCallback, useRef, useState } from "react";
import { ReactionPicker } from "./ReactionPicker.js";

const sizeVariants: Record<"compact" | "normal", { badge: string; text: string; button: string }> = {
  compact: {
    badge: "px-1.5 py-0.5 gap-1 text-xs",
    text: "text-xs",
    button: "h-6 w-6",
  },
  normal: {
    badge: "px-2 py-1 gap-1.5 text-sm",
    text: "text-sm",
    button: "h-7 w-7",
  },
};

interface ReactionBarProps {
  songId: number;
  reactions: ReactionGroup[];
  currentUserId: string | null;
  onToggleReaction: (songId: number, emoji: string) => void;
  isPending?: boolean;
  size?: "compact" | "normal";
}

export const ReactionBar = memo(function ReactionBar({
  songId,
  reactions,
  currentUserId,
  onToggleReaction,
  isPending = false,
  size = "normal",
}: ReactionBarProps): ReactNode {
  const [pickerOpen, setPickerOpen] = useState(false);
  const plusButtonRef = useRef<HTMLButtonElement>(null);
  const styles = sizeVariants[size];

  const handleBadgeClick = useCallback(
    (emoji: string) => {
      if (isPending) return;
      onToggleReaction(songId, emoji);
    },
    [songId, onToggleReaction, isPending],
  );

  const handlePickerSelect = useCallback(
    (emoji: string) => {
      setPickerOpen(false);
      onToggleReaction(songId, emoji);
    },
    [songId, onToggleReaction],
  );

  return (
    <div className="flex flex-wrap items-center gap-1">
      {reactions.map((group) => {
        const isUserReacted = currentUserId ? group.user_ids.includes(currentUserId) : false;
        return (
          <motion.button
            key={group.emoji}
            type="button"
            onClick={() => handleBadgeClick(group.emoji)}
            disabled={isPending || !currentUserId}
            animate={{ scale: 1 }}
            whileTap={{ scale: 0.9 }}
            className={`flex cursor-pointer items-center rounded-full border transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${styles.badge} ${
              isUserReacted
                ? "border-accent-primary/50 bg-accent-soft text-accent-primary"
                : "border-border bg-surface-elevated text-text-secondary hover:bg-surface-hover"
            }`}
            title={`${group.emoji} ${group.count}`}
          >
            <span>{group.emoji}</span>
            <span className={`font-mono font-semibold ${styles.text}`}>{group.count}</span>
          </motion.button>
        );
      })}
      {currentUserId && (
        <div className="relative">
          <button
            ref={plusButtonRef}
            type="button"
            onClick={() => setPickerOpen((prev) => !prev)}
            disabled={isPending}
            className={`flex cursor-pointer items-center justify-center rounded-full border border-dashed border-border text-text-muted transition-colors hover:border-text-secondary hover:text-text-secondary disabled:cursor-not-allowed disabled:opacity-40 ${styles.button}`}
            aria-label="Add reaction"
          >
            <Plus size={size === "compact" ? 12 : 14} />
          </button>
          {pickerOpen && (
            <ReactionPicker
              onSelect={handlePickerSelect}
              onClose={() => setPickerOpen(false)}
              anchorRef={plusButtonRef}
            />
          )}
        </div>
      )}
    </div>
  );
});
```

**Step 2: Type-check**

Run: `pnpm -r typecheck`
Expected: Will fail because `ReactionPicker` doesn't exist yet — that's the next task.

**Step 3: Do NOT commit yet** — wait for Task 8.

---

### Task 8: ReactionPicker Component

**Files:**
- Create: `packages/web/src/components/ReactionPicker.tsx`

**Step 1: Create the picker popover**

Create `packages/web/src/components/ReactionPicker.tsx`:

```typescript
import data from "@emoji-mart/data";
import Picker from "@emoji-mart/react";
import type { ReactNode, RefObject } from "react";
import { memo, useCallback, useEffect, useRef } from "react";

interface EmojiMartEmoji {
  native: string;
}

interface ReactionPickerProps {
  onSelect: (emoji: string) => void;
  onClose: () => void;
  anchorRef: RefObject<HTMLElement | null>;
}

export const ReactionPicker = memo(function ReactionPicker({
  onSelect,
  onClose,
  anchorRef,
}: ReactionPickerProps): ReactNode {
  const pickerRef = useRef<HTMLDivElement>(null);

  const handleEmojiSelect = useCallback(
    (emoji: EmojiMartEmoji) => {
      onSelect(emoji.native);
    },
    [onSelect],
  );

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      const target = event.target as Node;
      if (
        pickerRef.current &&
        !pickerRef.current.contains(target) &&
        anchorRef.current &&
        !anchorRef.current.contains(target)
      ) {
        onClose();
      }
    }

    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
      }
    }

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [onClose, anchorRef]);

  return (
    <div
      ref={pickerRef}
      className="absolute bottom-full right-0 z-[70] mb-2"
    >
      <Picker
        data={data}
        onEmojiSelect={handleEmojiSelect}
        theme="dark"
        previewPosition="none"
        skinTonePosition="none"
        maxFrequentRows={2}
        perLine={8}
      />
    </div>
  );
});
```

**Step 2: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 3: Commit both components**

```bash
git add packages/web/src/components/ReactionBar.tsx packages/web/src/components/ReactionPicker.tsx
git commit -m "feat(web): add ReactionBar and ReactionPicker components"
```

---

### Task 9: FloatingReaction and FloatingReactionLayer Components

**Files:**
- Create: `packages/web/src/components/FloatingReaction.tsx`
- Create: `packages/web/src/components/FloatingReactionLayer.tsx`

**Step 1: Create the single floating emoji component**

Create `packages/web/src/components/FloatingReaction.tsx`:

```typescript
import { motion } from "framer-motion";
import type { ReactNode } from "react";
import { memo } from "react";

interface FloatingReactionProps {
  emoji: string;
  id: string;
  offsetX: number;
  onComplete: (id: string) => void;
}

export const FloatingReaction = memo(function FloatingReaction({
  emoji,
  id,
  offsetX,
  onComplete,
}: FloatingReactionProps): ReactNode {
  return (
    <motion.div
      className="pointer-events-none absolute bottom-0 text-2xl"
      style={{ left: `calc(50% + ${offsetX}px)` }}
      initial={{ opacity: 1, y: 0, scale: 0.5 }}
      animate={{ opacity: 0, y: -120, scale: 1.2 }}
      transition={{ duration: 1.5, ease: "easeOut" }}
      onAnimationComplete={() => onComplete(id)}
    >
      {emoji}
    </motion.div>
  );
});
```

**Step 2: Create the layer that listens to socket events and spawns floating emojis**

Create `packages/web/src/components/FloatingReactionLayer.tsx`:

```typescript
import type { ReactionsUpdatedPayload } from "@music-player/shared";
import { SocketEvent } from "@music-player/shared";
import { AnimatePresence } from "framer-motion";
import type { ReactNode } from "react";
import { memo, useCallback, useEffect, useState } from "react";
import { socket } from "../lib/socket.js";
import { FloatingReaction } from "./FloatingReaction.js";

interface FloatingEmoji {
  id: string;
  emoji: string;
  offsetX: number;
}

interface FloatingReactionLayerProps {
  nowPlayingSongId: number | null;
}

let reactionCounter = 0;

export const FloatingReactionLayer = memo(function FloatingReactionLayer({
  nowPlayingSongId,
}: FloatingReactionLayerProps): ReactNode {
  const [floatingEmojis, setFloatingEmojis] = useState<FloatingEmoji[]>([]);

  useEffect(() => {
    function handleReactionsUpdated(payload: ReactionsUpdatedPayload) {
      if (payload.song_id !== nowPlayingSongId) return;
      if (payload.changed.action !== "added") return;

      reactionCounter += 1;
      const id = `float-${reactionCounter}`;
      const offsetX = Math.floor(Math.random() * 120) - 60; // -60 to +60

      setFloatingEmojis((prev) => [...prev, { id, emoji: payload.changed.emoji, offsetX }]);
    }

    socket.on(SocketEvent.REACTIONS_UPDATED, handleReactionsUpdated);
    return () => {
      socket.off(SocketEvent.REACTIONS_UPDATED, handleReactionsUpdated);
    };
  }, [nowPlayingSongId]);

  const handleComplete = useCallback((id: string) => {
    setFloatingEmojis((prev) => prev.filter((e) => e.id !== id));
  }, []);

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      <AnimatePresence>
        {floatingEmojis.map((item) => (
          <FloatingReaction
            key={item.id}
            id={item.id}
            emoji={item.emoji}
            offsetX={item.offsetX}
            onComplete={handleComplete}
          />
        ))}
      </AnimatePresence>
    </div>
  );
});
```

**Step 3: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 4: Commit**

```bash
git add packages/web/src/components/FloatingReaction.tsx packages/web/src/components/FloatingReactionLayer.tsx
git commit -m "feat(web): add floating emoji reaction animation components"
```

---

### Task 10: Integrate ReactionBar into PlaylistQueueRow

**Files:**
- Modify: `packages/web/src/components/PlaylistQueueRow.tsx`

**Step 1: Add reaction props and the ReactionBar to the row**

Add to imports:

```typescript
import type { ReactionGroup } from "@music-player/shared";
import { ReactionBar } from "./ReactionBar.js";
```

Add to `PlaylistQueueRowProps` interface (around line 40, before `}`):

```typescript
  reactions: ReactionGroup[];
  currentUserId: string | null;
  onToggleReaction: (songId: number, emoji: string) => void;
  isReactionPending?: boolean;
```

Add to the destructured props in the component signature:

```typescript
  reactions,
  currentUserId,
  onToggleReaction,
  isReactionPending = false,
```

Add the `ReactionBar` inside the row. Place it after the song title/info `<div>` (after the `flex-col gap-0.5` div, around line 171), inside a new wrapper:

Find the section with `<span className="hidden w-20 truncate text-xs-plus text-text-secondary sm:block">` (line 172). Before that span, add:

```typescript
      <div className="hidden shrink-0 sm:block" onClick={(e) => e.stopPropagation()}>
        <ReactionBar
          songId={song.id}
          reactions={reactions}
          currentUserId={currentUserId}
          onToggleReaction={onToggleReaction}
          isPending={isReactionPending}
          size="compact"
        />
      </div>
```

**Step 2: Type-check**

Run: `pnpm -r typecheck`
Expected: Type errors in `PlaylistQueueSection.tsx` where `PlaylistQueueRow` is rendered without the new required props. That will be fixed in Task 12.

**Step 3: Commit**

```bash
git add packages/web/src/components/PlaylistQueueRow.tsx
git commit -m "feat(web): add ReactionBar to PlaylistQueueRow"
```

---

### Task 11: Integrate Reactions into NowPlayingBar

**Files:**
- Modify: `packages/web/src/components/NowPlayingBar.tsx`

**Step 1: Add reaction props**

Add to imports:

```typescript
import type { ReactionGroup } from "@music-player/shared";
import { ReactionBar } from "./ReactionBar.js";
import { FloatingReactionLayer } from "./FloatingReactionLayer.js";
```

Add to `NowPlayingBarProps` (around line 65, before `}`):

```typescript
  reactions: ReactionGroup[];
  currentUserId: string | null;
  onToggleReaction: (songId: number, emoji: string) => void;
  isReactionPending?: boolean;
```

Add to the component destructuring.

**Step 2: Add ReactionBar to the desktop bar**

In the **desktop bar's "Left: song info" section** (around line 607-610), after the vote count badge span and the `added_by_name` span, add the ReactionBar:

After line 610 (`</span>` of the `added_by_name` line), add:

```typescript
                  {song && (
                    <div onClick={(e) => e.stopPropagation()}>
                      <ReactionBar
                        songId={song.id}
                        reactions={reactions}
                        currentUserId={currentUserId}
                        onToggleReaction={onToggleReaction}
                        isPending={isReactionPending}
                        size="compact"
                      />
                    </div>
                  )}
```

**Step 3: Add FloatingReactionLayer to the fullscreen player**

In the **fullscreen player content area** (around line 866), add the FloatingReactionLayer as a sibling of the content card, wrapped to stay within the card bounds. Inside the fullscreen card `<div>` (the one with `max-w-lg`), add at the end before the card's closing `</div>`:

After the admin broadcast controls section (around line 1063), before `</div>` of the card:

```typescript
            {/* Floating reaction animations */}
            <FloatingReactionLayer nowPlayingSongId={song?.id ?? null} />
```

Also make the card div `relative` by adding `relative` to its className (the div around line 866 with `flex w-full max-w-lg`).

**Step 4: Add ReactionBar to the fullscreen player's song info section**

In the fullscreen player's "Song info + vote inline" area (around line 876-903), after the vote count badge and the LIVE/PREPARING status, add:

After line 902 (closing `</div>` of the LIVE indicator), add:

```typescript
              {song && (
                <div className="w-full max-w-72" onClick={(e) => e.stopPropagation()}>
                  <ReactionBar
                    songId={song.id}
                    reactions={reactions}
                    currentUserId={currentUserId}
                    onToggleReaction={onToggleReaction}
                    isPending={isReactionPending}
                  />
                </div>
              )}
```

**Step 5: Type-check**

Run: `pnpm -r typecheck`
Expected: Type errors in the parent that renders `NowPlayingBar` — those will be fixed in Task 12.

**Step 6: Commit**

```bash
git add packages/web/src/components/NowPlayingBar.tsx
git commit -m "feat(web): integrate reactions and floating animations into NowPlayingBar"
```

---

### Task 12: Wire Up Reactions in Parent Components

**Files:**
- Modify: `packages/web/src/components/PlaylistQueueSection.tsx` (or wherever `PlaylistQueueRow` is rendered)
- Modify: the parent that renders `NowPlayingBar` (find via grep)

This task connects the reaction data from TanStack Query to the components, wires up the toggle mutation, and handles optimistic updates + socket event cache updates.

**Step 1: Find the parent components**

Run: `grep -rn "NowPlayingBar" packages/web/src/ --include="*.tsx" -l` to find where `NowPlayingBar` is rendered.

Run: `grep -rn "PlaylistQueueRow" packages/web/src/ --include="*.tsx" -l` to confirm `PlaylistQueueSection.tsx`.

**Step 2: Add the reaction toggle mutation to PlaylistQueueSection**

In `PlaylistQueueSection.tsx`, add:

```typescript
import { toggleReaction } from "../lib/reactions.js";
```

Add a mutation:

```typescript
const reactionMutation = useMutation({
  mutationFn: (params: { song_id: number; emoji: string }) =>
    toggleReaction({ data: params }),
});
```

Add a handler:

```typescript
const handleToggleReaction = useCallback(
  (songId: number, emoji: string) => {
    reactionMutation.mutate({ song_id: songId, emoji });
  },
  [reactionMutation],
);
```

Pass to each `PlaylistQueueRow`:

```typescript
reactions={song.reactions}
currentUserId={user?.slack_id ?? null}
onToggleReaction={handleToggleReaction}
isReactionPending={reactionMutation.isPending}
```

**Step 3: Add socket listener for reactions:updated to update the TanStack Query cache**

In the same component (or a hook), listen for `SocketEvent.REACTIONS_UPDATED` and update the playlist query cache:

```typescript
useEffect(() => {
  function handleReactionsUpdated(payload: ReactionsUpdatedPayload) {
    queryClient.setQueryData<PlaylistResponse>(
      ["playlist", "today"],
      (old) => {
        if (!old) return old;
        return {
          ...old,
          songs: old.songs.map((s) =>
            s.id === payload.song_id ? { ...s, reactions: payload.reactions } : s,
          ),
        };
      },
    );
  }

  socket.on(SocketEvent.REACTIONS_UPDATED, handleReactionsUpdated);
  return () => {
    socket.off(SocketEvent.REACTIONS_UPDATED, handleReactionsUpdated);
  };
}, [queryClient]);
```

Import `ReactionsUpdatedPayload` and `SocketEvent` from `@music-player/shared`, and `socket` from `../lib/socket.js`.

**Step 4: Wire up NowPlayingBar in its parent**

Find the parent rendering `NowPlayingBar` and pass the new props. The now-playing song reactions can come from the playlist query data (find the matching song by ID):

```typescript
const nowPlayingReactions = useMemo(() => {
  if (!nowPlaying || !playlistData) return [];
  const match = playlistData.songs.find((s) => s.id === nowPlaying.id);
  return match?.reactions ?? [];
}, [nowPlaying, playlistData]);
```

Then pass to NowPlayingBar:

```typescript
reactions={nowPlayingReactions}
currentUserId={user?.slack_id ?? null}
onToggleReaction={handleToggleReaction}
isReactionPending={reactionMutation.isPending}
```

**Step 5: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 6: Run all tests**

Run: `pnpm test`
Expected: All pass

**Step 7: Commit**

```bash
git add -A
git commit -m "feat(web): wire up reactions in PlaylistQueueSection and NowPlayingBar parent"
```

---

### Task 13: Final Verification and Cleanup

**Step 1: Run full test suite**

Run: `pnpm test`
Expected: All tests pass

**Step 2: Type-check all packages**

Run: `pnpm -r typecheck`
Expected: No errors

**Step 3: Lint**

Run: `pnpm lint`
Expected: No errors

**Step 4: Manual testing checklist**

Start both servers (`pnpm dev`) and verify in the browser at `https://127.0.0.1:3000`:

1. Open the queue — songs should render without errors
2. Click the `+` button on a queue row → emoji picker appears
3. Select an emoji → badge appears with count 1, highlighted border
4. Click the badge again → reaction removed
5. Add multiple different emojis to the same song → all show as separate badges
6. Open a second browser tab with a different user → reactions appear in real-time
7. When a song is now-playing, react → floating emoji drifts up and fades
8. Open fullscreen player → ReactionBar and floating animations work
9. Refresh page → reactions persist (DB-backed)

**Step 5: Final commit if any cleanup needed**

```bash
git add -A
git commit -m "chore: song reactions cleanup and verification"
```
