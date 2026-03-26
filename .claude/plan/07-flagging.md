# Song Flagging Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** Allow authenticated users to flag inappropriate songs; auto-suspend songs that reach 5 flags.

**Architecture:** Flag route added to the existing `internal.ts` Hono sub-app, following the same auth middleware + `validateBody` + prepared-statement pattern as votes. Web layer adds a `flagSong` server function in a new `packages/web/src/lib/flags.ts` file and a reusable `FlagButton` + `FlagModal` component pair. Shared types and constants extended for the flag domain.

**Tech Stack:** Hono (server routes), bun:sqlite (prepared statements), TanStack Start server functions, TanStack Query, React 19, Tailwind v4, Lucide React icons.

---

## Design Reference

**Design files:** `designs/screen-2-playlist-queue.pen`, `designs/screen-4-voting.pen`

**Design tokens (shared across both screens):**

| Token | Value | Usage |
|---|---|---|
| `$page-bg` | `#121212` | Page background |
| `$surface` | `#1E1E1E` | Card/row background |
| `$surface-elevated` | `#282828` | Elevated surface |
| `$surface-hover` | `#333333` | Hover state background |
| `$border` | `#333333` | Dividers |
| `$green-accent` | `#1DB954` | Primary action, active state |
| `$red-accent` | `#E74C3C` | Danger/flagged state |
| `$text-primary` | `#FFFFFF` | Primary text |
| `$text-secondary` | `#B3B3B3` | Secondary text |
| `$text-muted` | `#6A6A6A` | Muted/placeholder text |

**Flag button visual spec (no explicit flag button in design — derive from existing patterns):**
- Default state: `Flag` icon (`lucide/flag`), color `$text-muted` (`#6A6A6A`), size 14×14
- Flagged by me: `Flag` icon, color `$red-accent` (`#E74C3C`), disabled
- Own song: button hidden entirely
- Playlist row: positioned as a small icon-only button on the far right of each row, after the Votes column
- Voting card: positioned bottom-right of the card, next to the VoteButton

**Modal overlay:** dark overlay `rgba(0,0,0,0.7)`, modal card `$surface-elevated` (`#282828`), `cornerRadius` 12, padding 24, width ~400px.

---

## Task 1: Shared — Add Flag Types and Constant

**Files:**
- Modify: `packages/shared/src/types.ts`
- Modify: `packages/shared/src/constants.ts`

### Step 1: Add `FLAG_THRESHOLD` constant

Open `packages/shared/src/constants.ts`. Append at the bottom:

```typescript
export const FLAG_THRESHOLD = 5;
```

### Step 2: Add flag-related types to `packages/shared/src/types.ts`

Append after the `NowPlaying` interface:

```typescript
export interface FlagResult {
  flag_count: number;
  suspended: boolean;
}

export interface FlagCount {
  count: number;
}
```

Note: `SongWithVotes` will also need `user_flagged` and `is_own_song` is already present. We extend `SongWithVotes` in a later task rather than editing it here, to keep diffs small.

### Step 3: Type-check

```bash
pnpm -r typecheck
```

Expected: No errors.

### Step 4: Commit

```bash
git add packages/shared/src/types.ts packages/shared/src/constants.ts
git commit -m "feat(shared): add FlagResult, FlagCount types and FLAG_THRESHOLD constant"
```

---

## Task 2: Server — `POST /internal/songs/flag` endpoint

**Files:**
- Modify: `packages/server/src/routes/internal.ts`

The `flags` table already exists in the schema (from db-schema.ts SCHEMA_V2):
```sql
CREATE TABLE IF NOT EXISTS flags (
  song_id    INTEGER NOT NULL REFERENCES songs(id),
  user_id    TEXT NOT NULL REFERENCES users(slack_id),
  reason     TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (song_id, user_id)
);
```

### Step 1: Write a failing test

Create `packages/server/src/routes/internal.flag.test.ts`:

```typescript
import { describe, expect, it } from "bun:test";
import { app } from "../index.js";

const SECRET = process.env.INTERNAL_API_SECRET ?? "test-secret";

function headers(sessionId?: string) {
  return {
    "Content-Type": "application/json",
    "x-internal-secret": SECRET,
    ...(sessionId ? { "x-session-id": sessionId } : {}),
  };
}

describe("POST /internal/songs/flag", () => {
  it("returns 400 when song_id is missing", async () => {
    const res = await app.request("/internal/songs/flag", {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({}),
    });
    expect(res.status).toBe(400);
  });
});
```

### Step 2: Run to verify it fails

```bash
bun test packages/server/src/routes/internal.flag.test.ts
```

Expected: FAIL (route doesn't exist yet).

### Step 3: Add flag imports to `internal.ts`

At the top of `packages/server/src/routes/internal.ts`, add `FlagResult` and `FLAG_THRESHOLD` to existing imports:

```typescript
import type {
  FlagResult,
  // ... existing imports
} from "@music-player/shared";
import {
  FLAG_THRESHOLD,
  // ... existing imports
} from "@music-player/shared";
```

### Step 4: Add the flag routes to `internal.ts`

Add the following block **after** the votes section (after line ~580, before the playlist section). Follow the exact same middleware pattern as votes:

```typescript
// ── Songs/flag routes ──────────────────────────────────────────────

app.use("/songs/flag*", authMiddleware);

const flagSongSchema = z.object({
  song_id: z.number().int().positive(),
  reason: z.string().max(500).optional(),
});

app.post("/songs/flag", (c): Response => {
  const user = c.get("user");
  const body = c.get("body");
  const [data, error] = validateBody(flagSongSchema, body, c);
  if (error) return error;

  const song = db
    .prepare(`SELECT id, added_by, status FROM songs WHERE id = ?1`)
    .get(data.song_id) as { id: number; added_by: string; status: string } | null;

  if (!song) {
    return c.json({ success: false, error: "Song not found" }, 404);
  }

  if (song.added_by === user.slack_id) {
    return c.json({ success: false, error: "Cannot flag your own song" }, 403);
  }

  const existing = db
    .prepare(`SELECT 1 FROM flags WHERE song_id = ?1 AND user_id = ?2`)
    .get(data.song_id, user.slack_id);

  if (existing) {
    return c.json({ success: false, error: "Already flagged" }, 409);
  }

  db.prepare(`INSERT INTO flags (song_id, user_id, reason) VALUES (?1, ?2, ?3)`).run(
    data.song_id,
    user.slack_id,
    data.reason ?? null,
  );

  const row = db
    .prepare(`SELECT COUNT(*) as count FROM flags WHERE song_id = ?1`)
    .get(data.song_id) as { count: number };

  const flagCount = row.count;
  let suspended = false;

  if (flagCount >= FLAG_THRESHOLD && song.status === "active") {
    db.prepare(`UPDATE songs SET status = 'suspended' WHERE id = ?1`).run(data.song_id);
    suspended = true;
  }

  return c.json({
    success: true,
    data: { flag_count: flagCount, suspended } satisfies FlagResult,
  });
});

const flagCountSchema = z.object({
  song_id: z.number().int().positive(),
});

app.post("/songs/flag-count", (c): Response => {
  const body = c.get("body");
  const [data, error] = validateBody(flagCountSchema, body, c);
  if (error) return error;

  const row = db
    .prepare(`SELECT COUNT(*) as count FROM flags WHERE song_id = ?1`)
    .get(data.song_id) as { count: number };

  return c.json({ success: true, data: { count: row.count } });
});
```

**Note:** `/songs/flag-count` is a public route (no auth required) — the `authMiddleware` only covers `/songs/flag*` paths that need protection. But `flag-count` has the same prefix, so we need to be careful. Use a more specific glob pattern:

```typescript
app.use("/songs/flag", authMiddleware);
```

(Not `/songs/flag*` — that would require auth for flag-count too. The flag-count route is informational and public per the task spec.)

### Step 5: Run the failing test — now it should pass

```bash
bun test packages/server/src/routes/internal.flag.test.ts
```

Expected: PASS (400 for missing song_id).

### Step 6: Expand tests

Add more cases to `internal.flag.test.ts`:

```typescript
// Additional cases to add inside the describe block:

it("returns 404 when song does not exist", async () => {
  // Need a valid session — skip this test if DB not seeded
  // Mark as TODO for integration test phase
});

it("returns 409 when song already flagged by same user", async () => {
  // TODO: integration test
});
```

_(Full integration tests require a seeded DB with sessions — mark as known gap and proceed.)_

### Step 7: Type-check and lint

```bash
pnpm -r typecheck && pnpm lint
```

Expected: No errors.

### Step 8: Commit

```bash
git add packages/server/src/routes/internal.ts packages/server/src/routes/internal.flag.test.ts
git commit -m "feat(server): add POST /internal/songs/flag and /songs/flag-count routes"
```

---

## Task 3: Extend `SongWithVotes` with flag fields

The voting page needs to know whether the current user has flagged each song. We extend `SongWithVotes` to include `user_flagged`.

**Files:**
- Modify: `packages/shared/src/types.ts`
- Modify: `packages/server/src/routes/internal.ts` (update `/votes/songs-today` query)

### Step 1: Extend `SongWithVotes`

In `packages/shared/src/types.ts`, add `user_flagged` to `SongWithVotes`:

```typescript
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
  user_flagged: boolean;  // ← add this
}
```

### Step 2: Update `/votes/songs-today` query in `internal.ts`

In the `SongRow` type definition (around line ~495), add `user_flagged: number` field:

```typescript
type SongRow = {
  // ... existing fields ...
  user_flagged: number;  // ← add
};
```

Update the SQL queries in both the `rising` branch and the default branch to include flag join. For the default branch (non-rising), update the SELECT:

```sql
SELECT
  s.id, s.youtube_id, s.title, s.thumbnail_url, s.added_by, s.date, s.status, s.created_at,
  COUNT(DISTINCT v.user_id) AS vote_count,
  MAX(CASE WHEN v.user_id = ?1 THEN 1 ELSE 0 END) AS user_voted,
  CASE WHEN s.added_by = ?1 THEN 1 ELSE 0 END AS is_own_song,
  MAX(CASE WHEN f.user_id = ?1 THEN 1 ELSE 0 END) AS user_flagged
FROM songs s
LEFT JOIN votes v ON v.song_id = s.id
LEFT JOIN flags f ON f.song_id = s.id
WHERE s.date = ?2 AND s.status = 'active'
GROUP BY s.id
ORDER BY ${orderBy}
```

For the `rising` branch:

```sql
SELECT
  s.id, s.youtube_id, s.title, s.thumbnail_url, s.added_by, s.date, s.status, s.created_at,
  COUNT(DISTINCT v.user_id) AS vote_count,
  MAX(CASE WHEN v.user_id = ?1 THEN 1 ELSE 0 END) AS user_voted,
  CASE WHEN s.added_by = ?1 THEN 1 ELSE 0 END AS is_own_song,
  COUNT(DISTINCT rv.user_id) AS recent_votes,
  MAX(CASE WHEN f.user_id = ?1 THEN 1 ELSE 0 END) AS user_flagged
FROM songs s
LEFT JOIN votes v ON v.song_id = s.id
LEFT JOIN votes rv ON rv.song_id = s.id AND rv.created_at > datetime('now', '-30 minutes')
LEFT JOIN flags f ON f.song_id = s.id
WHERE s.date = ?2 AND s.status = 'active'
GROUP BY s.id
ORDER BY recent_votes DESC, s.created_at ASC
```

Update the `rows.map()` return to include `user_flagged`:

```typescript
return c.json({
  success: true,
  data: rows.map((row) => ({
    // ... existing fields ...
    user_flagged: row.user_flagged === 1,
  })),
});
```

### Step 3: Type-check

```bash
pnpm -r typecheck
```

Expected: No errors. If web compilation fails on `user_flagged` not existing on `SongWithVotes`, that confirms the type is picked up — it shouldn't error since we're adding a new field.

### Step 4: Commit

```bash
git add packages/shared/src/types.ts packages/server/src/routes/internal.ts
git commit -m "feat(shared,server): extend SongWithVotes with user_flagged, join flags in songs-today query"
```

---

## Task 4: Web — `flagSong` server function

**Files:**
- Create: `packages/web/src/lib/flags.ts`

### Step 1: Create `packages/web/src/lib/flags.ts`

```typescript
import type { FlagResult } from "@music-player/shared";
import { createServerFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";
import { z } from "zod";
import { forwardToServer } from "./internal-api.js";

export const flagSong = createServerFn({ method: "POST" })
  .inputValidator(
    z.object({
      song_id: z.number().int().positive(),
      reason: z.string().max(500).optional(),
    }),
  )
  .handler(async ({ data }): Promise<FlagResult> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<FlagResult>("/songs/flag", {
      session_id: sessionId,
      song_id: data.song_id,
      reason: data.reason,
    });
  });
```

### Step 2: Type-check

```bash
pnpm -r typecheck
```

Expected: No errors.

### Step 3: Commit

```bash
git add packages/web/src/lib/flags.ts
git commit -m "feat(web): add flagSong server function"
```

---

## Task 5: Web — `FlagButton` and `FlagModal` components

**Files:**
- Create: `packages/web/src/components/FlagButton.tsx`
- Create: `packages/web/src/components/FlagModal.tsx`

### Step 1: Create `FlagModal.tsx`

Modal with dark overlay, optional reason textarea, Confirm/Cancel:

```typescript
import { type ReactNode, useState } from "react";

interface FlagModalProps {
  onConfirm: (reason?: string) => void;
  onCancel: () => void;
}

export function FlagModal({ onConfirm, onCancel }: FlagModalProps): ReactNode {
  const [reason, setReason] = useState("");

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center"
      style={{ backgroundColor: "rgba(0,0,0,0.7)" }}
    >
      <div className="flex w-[400px] flex-col gap-5 rounded-xl bg-[#282828] p-6">
        <div className="flex flex-col gap-1">
          <span className="text-base font-semibold text-white">Flag this song?</span>
          <span className="text-[13px] text-[#B3B3B3]">
            Flag songs you find inappropriate. After 5 flags the song will be suspended for review.
          </span>
        </div>
        <textarea
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Reason (optional)"
          rows={3}
          maxLength={500}
          className="resize-none rounded-lg bg-[#1E1E1E] px-3 py-2 text-[13px] text-white placeholder-[#6A6A6A] outline-none"
        />
        <div className="flex justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg bg-[#333333] px-4 py-2 text-sm text-white hover:bg-[#444444] transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => onConfirm(reason.trim() || undefined)}
            className="rounded-lg bg-[#E74C3C] px-4 py-2 text-sm font-semibold text-white hover:opacity-90 transition-opacity"
          >
            Flag Song
          </button>
        </div>
      </div>
    </div>
  );
}
```

### Step 2: Create `FlagButton.tsx`

```typescript
import { Flag } from "lucide-react";
import { type ReactNode, useState } from "react";
import { FlagModal } from "./FlagModal.js";

interface FlagButtonProps {
  songId: number;
  isOwnSong: boolean;
  userFlagged: boolean;
  onFlag: (songId: number, reason?: string) => void;
}

const flagIconVariants: Record<"default" | "flagged", string> = {
  default: "text-[#6A6A6A] hover:text-[#E74C3C] transition-colors",
  flagged: "text-[#E74C3C]",
};

export function FlagButton({
  songId,
  isOwnSong,
  userFlagged,
  onFlag,
}: FlagButtonProps): ReactNode {
  const [showModal, setShowModal] = useState(false);

  if (isOwnSong) return null;

  const handleConfirm = (reason?: string): void => {
    setShowModal(false);
    onFlag(songId, reason);
  };

  const variant = userFlagged ? "flagged" : "default";

  return (
    <>
      <button
        type="button"
        disabled={userFlagged}
        onClick={() => setShowModal(true)}
        className={`flex items-center justify-center rounded p-1 ${flagIconVariants[variant]} disabled:cursor-not-allowed`}
        aria-label="Flag song as inappropriate"
      >
        <Flag size={14} strokeWidth={2} />
      </button>
      {showModal && (
        <FlagModal onConfirm={handleConfirm} onCancel={() => setShowModal(false)} />
      )}
    </>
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
git add packages/web/src/components/FlagButton.tsx packages/web/src/components/FlagModal.tsx
git commit -m "feat(web): add FlagButton and FlagModal components"
```

---

## Task 6: Web — Integrate flag button into the Voting page

**Files:**
- Modify: `packages/web/src/routes/_app/voting.tsx`

### Step 1: Read the current file first

Read `packages/web/src/routes/_app/voting.tsx` before editing.

### Step 2: Add flag mutation

In the `VotingPage` component, add a `useMutation` for flagging alongside the existing vote mutation. Import `flagSong` from `../../lib/flags.js` and `FlagButton` from `../../components/FlagButton.js`.

Add the mutation in the page component body:

```typescript
const flagMutation = useMutation({
  mutationFn: ({ song_id, reason }: { song_id: number; reason?: string }) =>
    flagSong({ data: { song_id, reason } }),
  onSuccess: (result, { song_id }) => {
    if (result.suspended) {
      queryClient.setQueryData(
        ["songs-today", activeFilter],
        (old: SongWithVotes[] | undefined) =>
          old?.filter((s) => s.id !== song_id) ?? [],
      );
    } else {
      queryClient.invalidateQueries({ queryKey: ["songs-today"] });
    }
  },
  onError: (err: Error) => {
    if (err.message.includes("Already flagged")) {
      // Silently ignore — UI should prevent this
      return;
    }
    console.error("Flag failed:", err.message);
  },
});
```

### Step 3: Thread `onFlag` handler down to `SongCard`

Add `onFlag` prop to `SongCardProps` interface:

```typescript
interface SongCardProps {
  song: SongWithVotes;
  onVote: (song: SongWithVotes) => void;
  onFlag: (songId: number, reason?: string) => void;  // ← add
}
```

In `SongCard`, add `FlagButton` after `VoteButton` in the bottom row:

```tsx
<div className="flex items-center justify-between">
  <span className="text-[11px] text-text-muted">by @{song.added_by}</span>
  <div className="flex items-center gap-2">
    <FlagButton
      songId={song.id}
      isOwnSong={song.is_own_song}
      userFlagged={song.user_flagged}
      onFlag={onFlag}
    />
    <VoteButton song={song} onVote={onVote} />
  </div>
</div>
```

In `SongGrid`, thread `onFlag` down from grid to card.

In `VotingPage`, pass handler to `SongGrid`:

```tsx
onFlag={(songId, reason) =>
  flagMutation.mutate({ song_id: songId, reason })
}
```

### Step 4: Type-check and lint

```bash
pnpm -r typecheck && pnpm lint
```

Expected: No errors. Fix any `user_flagged` property-not-found issues (they should resolve once Task 3 is complete).

### Step 5: Commit

```bash
git add packages/web/src/routes/_app/voting.tsx
git commit -m "feat(web): add FlagButton to voting page song cards"
```

---

## Task 7: Web — Integrate flag button into the Playlist page

The playlist page shows `PlaylistSong` rows, which don't currently have flag fields. The playlist is a public view and flags are per-user — we need to decide how to handle this.

**Design decision (per task spec):** Flag button appears on playlist page. The playlist query returns `PlaylistSong` which has no `user_flagged`/`is_own_song`. We need to extend `PlaylistSong` or keep a separate flag state client-side.

**Approach:** Track flagged song IDs in a local `Set<number>` state (optimistic). On flag success, add to local set. This avoids a round-trip to fetch per-song flag state for the playlist. Own-song detection: the playlist page has access to the current user from session; pass `currentUserId` down to rows.

**Files:**
- Modify: `packages/web/src/routes/_app/playlist.tsx`

### Step 1: Read the playlist page

Read `packages/web/src/routes/_app/playlist.tsx` before editing.

### Step 2: Add flag state and mutation to `PlaylistPage`

```typescript
const [flaggedIds, setFlaggedIds] = useState<Set<number>>(new Set());

const flagMutation = useMutation({
  mutationFn: ({ song_id, reason }: { song_id: number; reason?: string }) =>
    flagSong({ data: { song_id, reason } }),
  onSuccess: (result, { song_id }) => {
    setFlaggedIds((prev) => new Set([...prev, song_id]));
    if (result.suspended) {
      queryClient.setQueryData(["playlist-today"], (old: PlaylistResponse | undefined) => {
        if (!old) return old;
        return {
          ...old,
          songs: old.songs.filter((s) => s.id !== song_id),
        };
      });
    }
  },
});
```

Import `flagSong` from `../../lib/flags.js` and `FlagButton` from `../../components/FlagButton.js`.

### Step 3: Pass flag info to `PlaylistRow`

Update `PlaylistRowProps`:

```typescript
interface PlaylistRowProps {
  song: PlaylistSong;
  isOwnSong: boolean;     // ← add
  userFlagged: boolean;   // ← add
  onFlag: (songId: number, reason?: string) => void;  // ← add
}
```

In `PlaylistRow`, add `FlagButton` after `VoteBadge`:

```tsx
// At the right end of the row, after VoteBadge:
<FlagButton
  songId={song.id}
  isOwnSong={isOwnSong}
  userFlagged={userFlagged}
  onFlag={onFlag}
/>
```

In `PlaylistPage`, pass the current user's slack_id to each row. The session/user data is typically available from a loader or query. Check how the voting page gets the current user — use the same pattern (likely from `fetchAuthMe` or context).

```tsx
{songs.map((song) => (
  <PlaylistRow
    key={song.id}
    song={song}
    isOwnSong={song.added_by_name === currentUser?.display_name}
    userFlagged={flaggedIds.has(song.id)}
    onFlag={(songId, reason) => flagMutation.mutate({ song_id: songId, reason })}
  />
))}
```

**Note:** `PlaylistSong` has `added_by_name` (display name), not `added_by` (slack_id). Compare by display name as best-effort for own-song detection, or skip own-song hiding on playlist and just check on the server (the server already guards against self-flagging with a 403).

### Step 4: Type-check and lint

```bash
pnpm -r typecheck && pnpm lint
```

Expected: No errors.

### Step 5: Commit

```bash
git add packages/web/src/routes/_app/playlist.tsx
git commit -m "feat(web): add FlagButton to playlist rows"
```

---

## Task 8: Final verification

### Step 1: Full type-check

```bash
pnpm -r typecheck
```

Expected: No errors across all packages.

### Step 2: Full lint

```bash
pnpm lint
```

Expected: No errors.

### Step 3: Run server tests

```bash
bun test packages/server/src
```

Expected: All tests pass.

### Step 4: Manual acceptance checklist

Start the dev server:
```bash
pnpm dev
```

Verify each acceptance criterion from the task spec:

- [ ] Flag button visible on playlist page rows (right side, after votes)
- [ ] Flag button visible on voting page song cards (bottom-right, muted gray icon)
- [ ] Own song: flag button is hidden (not rendered)
- [ ] Click flag → confirmation modal appears with optional reason textarea
- [ ] Cancel → modal closes, nothing happens
- [ ] Confirm → server called, toast/feedback shown
- [ ] Already flagged: button shows red flag icon, disabled (no second modal)
- [ ] After 5 flags: song disappears from the list immediately
- [ ] Song `status` in DB = `suspended` after 5 flags
- [ ] No TypeScript errors: `pnpm -r typecheck` passes

### Step 5: Final commit (if any cleanup)

```bash
git add -p  # stage only deliberate changes
git commit -m "feat(flagging): complete song flagging feature"
```

---

## Known Gaps / Follow-up

- **Integration tests** for flag routes require seeded DB with valid sessions. Marked as TODO in the test file.
- **Admin UI** to review suspended songs is in Task 09 (admin-pages), not in scope here.
- **Playlist own-song detection** uses display name comparison (imperfect). Proper fix would require adding `added_by` (slack_id) to `PlaylistSong` — out of scope for this task.
- **Toast notifications** on flag success: if a toast system exists, wire it up. If not, the mutation error/success is silently handled — add a toast when that system is available.
