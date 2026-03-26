# User Deflag (Unflag Song) Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** Allow users to remove their own flag from a song via a toggle-like interaction with confirmation modal.

**Architecture:** Add a new `POST /songs/unflag` server route that deletes the user's flag row. The existing `FlagButton` component becomes a toggle — when `userFlagged=true`, clicking opens an `UnflagModal` instead of `FlagModal`. Suspended songs remain suspended regardless of unflags (admin must still reinstate).

**Tech Stack:** Hono route (Bun), TanStack server function + mutation (React 19), Tailwind v4, Zod validation

---

## Task 1: Add `UnflagResult` type to shared package

**Files:**
- Modify: `packages/shared/src/types.ts:164-168`

**Step 1: Add the type**

In `packages/shared/src/types.ts`, add `UnflagResult` directly after the existing `FlagResult` interface (line 164):

```typescript
export interface UnflagResult {
  flag_count: number;
}
```

Insert it between `FlagResult` (ends line 164) and `FlagCount` (starts line 166).

**Step 2: Type-check**

Run: `pnpm -r typecheck`
Expected: PASS (no consumers yet)

**Step 3: Commit**

```bash
git add packages/shared/src/types.ts
git commit -m "feat(shared): add UnflagResult type"
```

---

## Task 2: Add `POST /songs/unflag` server route

**Files:**
- Modify: `packages/server/src/routes/internal.ts` (insert after the `/songs/flag` route block, around line 1043)

**Step 1: Write the failing test**

Create `packages/server/src/routes/internal.unflag.test.ts`:

```typescript
import { describe, expect, it } from "bun:test";

const { default: app } = await import("../index.js");
const SECRET = process.env.INTERNAL_API_SECRET ?? "test-secret";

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

describe("POST /internal/songs/unflag", () => {
  it("returns 400 when song_id is missing", async () => {
    const res = await post("/songs/unflag", {});
    expect(res.status).toBe(400);
  });
});
```

**Step 2: Run test to verify it fails**

Run: `bun test packages/server/src/routes/internal.unflag.test.ts`
Expected: FAIL — route doesn't exist yet, returns 404

**Step 3: Write the route implementation**

In `packages/server/src/routes/internal.ts`, add the following block after the existing `/songs/flag-count` route (after line 1043). Use the same patterns as the flag route:

```typescript
// ── Songs/unflag routes ──────────────────────────────────────────────

app.use("/songs/unflag", authMiddleware);

const unflagSongSchema = z.object({
  song_id: z.number().int().positive(),
});

app.post("/songs/unflag", async (c): Promise<Response> => {
  const user = c.get("user");
  const body = c.get("body");
  const [data, error] = validateBody(unflagSongSchema, body, c);
  if (error) return error;

  const song = db
    .prepare(`SELECT id FROM songs WHERE id = ?1`)
    .get(data.song_id) as { id: number } | null;

  if (!song) {
    return c.json({ success: false, error: "Song not found" }, 404);
  }

  const existing = db
    .prepare(`SELECT 1 FROM flags WHERE song_id = ?1 AND user_id = ?2`)
    .get(data.song_id, user.slack_id);

  if (!existing) {
    return c.json({ success: false, error: "Not flagged" }, 404);
  }

  db.prepare(`DELETE FROM flags WHERE song_id = ?1 AND user_id = ?2`).run(
    data.song_id,
    user.slack_id,
  );

  const row = db
    .prepare(`SELECT COUNT(*) as count FROM flags WHERE song_id = ?1`)
    .get(data.song_id) as { count: number };

  return c.json({
    success: true,
    data: { flag_count: row.count } satisfies UnflagResult,
  });
});
```

Also add `UnflagResult` to the existing type import at the top of the file (line 1-19). Add it to the `import type` block from `@music-player/shared`:

```typescript
import type {
  // ... existing imports ...
  UnflagResult,
} from "@music-player/shared";
```

**Step 4: Run test to verify it passes**

Run: `bun test packages/server/src/routes/internal.unflag.test.ts`
Expected: PASS

**Step 5: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 6: Commit**

```bash
git add packages/server/src/routes/internal.ts packages/server/src/routes/internal.unflag.test.ts
git commit -m "feat(server): add POST /songs/unflag route"
```

---

## Task 3: Add `unflagSong` server function in web package

**Files:**
- Modify: `packages/web/src/lib/flags.ts`

**Step 1: Add the server function**

In `packages/web/src/lib/flags.ts`, add `UnflagResult` to the type import and add the new server function after the existing `flagSong`:

```typescript
import type { FlagResult, UnflagResult } from "@music-player/shared";
```

Then add at the end of the file:

```typescript
const unflagSongInputSchema = z.object({
  song_id: z.number().int().positive(),
});

export const unflagSong = createServerFn({ method: "POST" })
  .inputValidator(unflagSongInputSchema)
  .handler(async ({ data }): Promise<UnflagResult> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<UnflagResult>("/songs/unflag", {
      session_id: sessionId,
      song_id: data.song_id,
    });
  });
```

**Step 2: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 3: Commit**

```bash
git add packages/web/src/lib/flags.ts
git commit -m "feat(web): add unflagSong server function"
```

---

## Task 4: Create `UnflagModal` component

**Files:**
- Create: `packages/web/src/components/UnflagModal.tsx`

**Step 1: Create the component**

Create `packages/web/src/components/UnflagModal.tsx`. Match the styling of the existing `FlagModal.tsx` (`packages/web/src/components/FlagModal.tsx`) but simplified — no reason textarea:

```tsx
import type { ReactNode } from "react";
import { ModalOverlay } from "./ModalOverlay.js";

interface UnflagModalProps {
  onConfirm: () => void;
  onCancel: () => void;
}

export function UnflagModal({ onConfirm, onCancel }: UnflagModalProps): ReactNode {
  return (
    <ModalOverlay onClose={onCancel} label="Remove flag">
      <div className="flex flex-col gap-5 rounded-xl bg-surface-elevated p-6">
        <div className="flex flex-col gap-1">
          <span className="text-base font-semibold text-text-primary">Remove your flag?</span>
          <span className="text-[13px] text-text-secondary">
            Your flag will be removed from this song.
          </span>
        </div>
        <div className="flex justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="cursor-pointer rounded-lg bg-surface-hover px-4 py-2 text-sm text-text-primary transition-all duration-200 hover:brightness-125"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="cursor-pointer rounded-lg bg-red-accent px-4 py-2 text-sm font-semibold text-text-primary transition-all duration-200 hover:brightness-110"
          >
            Remove Flag
          </button>
        </div>
      </div>
    </ModalOverlay>
  );
}
```

**Step 2: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 3: Commit**

```bash
git add packages/web/src/components/UnflagModal.tsx
git commit -m "feat(web): add UnflagModal component"
```

---

## Task 5: Update `FlagButton` to support unflagging

**Files:**
- Modify: `packages/web/src/components/FlagButton.tsx`

**Step 1: Update the component**

Replace the contents of `packages/web/src/components/FlagButton.tsx` with the following. Key changes:
- Add `onUnflag` prop
- Remove `disabled={userFlagged}` — button is always clickable
- When `userFlagged=true`, show `UnflagModal` instead of `FlagModal`
- Keep red styling when flagged but remove cursor-not-allowed

```tsx
import { Flag } from "lucide-react";
import { type ReactNode, useState } from "react";
import { FlagModal } from "./FlagModal.js";
import { UnflagModal } from "./UnflagModal.js";

interface FlagButtonProps {
  songId: number;
  isOwnSong: boolean;
  userFlagged: boolean;
  onFlag: (songId: number, reason?: string) => void;
  onUnflag: (songId: number) => void;
}

const flagIconVariants: Record<"default" | "flagged", string> = {
  default: "text-text-muted hover:text-red-accent transition-colors duration-200",
  flagged: "text-red-accent hover:text-text-muted transition-colors duration-200",
};

export function FlagButton({ songId, isOwnSong, userFlagged, onFlag, onUnflag }: FlagButtonProps): ReactNode {
  const [showModal, setShowModal] = useState(false);

  if (isOwnSong) return null;

  const handleFlagConfirm = (reason?: string): void => {
    setShowModal(false);
    onFlag(songId, reason);
  };

  const handleUnflagConfirm = (): void => {
    setShowModal(false);
    onUnflag(songId);
  };

  const variant = userFlagged ? "flagged" : "default";

  return (
    <>
      <button
        type="button"
        onClick={() => setShowModal(true)}
        className={`flex cursor-pointer items-center justify-center rounded p-2 ${flagIconVariants[variant]}`}
        aria-label={userFlagged ? "Remove flag from song" : "Flag song as inappropriate"}
      >
        <Flag size={14} strokeWidth={2} />
      </button>
      {showModal && !userFlagged && (
        <FlagModal onConfirm={handleFlagConfirm} onCancel={() => setShowModal(false)} />
      )}
      {showModal && userFlagged && (
        <UnflagModal onConfirm={handleUnflagConfirm} onCancel={() => setShowModal(false)} />
      )}
    </>
  );
}
```

**Step 2: Type-check**

Run: `pnpm -r typecheck`
Expected: FAIL — callers in `voting.tsx` and `playlist.tsx` don't pass `onUnflag` yet. This is expected; we'll fix in the next tasks.

**Step 3: Commit**

```bash
git add packages/web/src/components/FlagButton.tsx
git commit -m "feat(web): update FlagButton to support unflag toggle"
```

---

## Task 6: Wire unflag into voting page

**Files:**
- Modify: `packages/web/src/routes/_app/voting.tsx`

**Step 1: Add unflag mutation and pass through props**

In `packages/web/src/routes/_app/voting.tsx`:

1. Add `unflagSong` to the import from `../../lib/flags.js`:

```typescript
import { flagSong, unflagSong } from "../../lib/flags.js";
```

2. Add `unflagMutation` in the `VotingPage` component, right after the existing `flagMutation` (after line 96):

```typescript
  const unflagMutation = useMutation({
    mutationFn: ({ song_id }: { song_id: number }) =>
      unflagSong({ data: { song_id } }),
    onSuccess: (_result, { song_id }) => {
      queryClient.setQueryData(
        ["songs-today", activeFilter],
        (old: SongWithVotes[] | undefined) =>
          old?.map((s) => (s.id === song_id ? { ...s, user_flagged: false } : s)) ?? [],
      );
    },
    onError: (err: Error) => {
      if (err.message.includes("Not flagged") || err.message.includes("Not authenticated")) {
        return;
      }
      console.error("Unflag failed:", err.message);
    },
  });
```

3. Pass `onUnflag` to `SongGrid` (around line 115):

```tsx
<SongGrid
  songs={songs ?? []}
  isAdmin={user?.is_admin ?? false}
  isOffline={isOffline}
  onVote={handleVote}
  onFlag={(songId, reason) => flagMutation.mutate({ song_id: songId, reason })}
  onUnflag={(songId) => unflagMutation.mutate({ song_id: songId })}
/>
```

4. Update `SongGridProps` interface (around line 178) to add:

```typescript
  onUnflag: (songId: number) => void;
```

5. Update `SongGrid` function signature to destructure `onUnflag` and pass it to `SongCard`:

```typescript
function SongGrid({ songs, isAdmin, isOffline, onVote, onFlag, onUnflag }: SongGridProps): ReactNode {
```

Pass `onUnflag={onUnflag}` to each `SongCard`.

6. Update `SongCardProps` interface (around line 208) to add:

```typescript
  onUnflag: (songId: number) => void;
```

7. Update `SongCard` function signature to destructure `onUnflag` and pass it to `FlagButton`:

```typescript
function SongCard({ song, isAdmin, isOffline, onVote, onFlag, onUnflag }: SongCardProps): ReactNode {
```

In the JSX, pass `onUnflag` to `FlagButton`:

```tsx
<FlagButton
  songId={song.id}
  isOwnSong={song.is_own_song}
  userFlagged={song.user_flagged}
  onFlag={onFlag}
  onUnflag={onUnflag}
/>
```

**Step 2: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: PASS (or may still fail if playlist.tsx not updated — continue to next task)

**Step 3: Commit**

```bash
git add packages/web/src/routes/_app/voting.tsx
git commit -m "feat(web): wire unflag mutation into voting page"
```

---

## Task 7: Wire unflag into playlist page

**Files:**
- Modify: `packages/web/src/routes/_app/playlist.tsx`

**Step 1: Add unflag mutation and pass through props**

In `packages/web/src/routes/_app/playlist.tsx`:

1. Add `unflagSong` to the import:

```typescript
import { flagSong, unflagSong } from "../../lib/flags.js";
```

2. Add `unflagMutation` right after `flagMutation` (after line 50 area):

```typescript
  const unflagMutation = useMutation({
    mutationFn: ({ song_id }: { song_id: number }) =>
      unflagSong({ data: { song_id } }),
    onSuccess: (_result, { song_id }) => {
      queryClient.setQueryData(["playlist", "today"], (old: PlaylistResponse | undefined) => {
        if (!old) return old;
        return {
          ...old,
          songs: old.songs.map((s) => (s.id === song_id ? { ...s, user_flagged: false } : s)),
        };
      });
    },
    onError: (err: Error) => {
      if (err.message.includes("Not flagged") || err.message.includes("Not authenticated")) {
        return;
      }
      console.error("Unflag failed:", err.message);
    },
  });
```

3. Pass `onUnflag` to `PlaylistRow` (around line 83):

```tsx
<PlaylistRow
  key={song.id}
  song={song}
  isOwnSong={song.added_by === user?.slack_id}
  isAdmin={user?.is_admin ?? false}
  userFlagged={song.user_flagged}
  onFlag={(songId, reason) => flagMutation.mutate({ song_id: songId, reason })}
  onUnflag={(songId) => unflagMutation.mutate({ song_id: songId })}
  isReplay={data.is_replay}
/>
```

4. Update `PlaylistRowProps` interface (around line 198) to add:

```typescript
  onUnflag: (songId: number) => void;
```

5. Update `PlaylistRow` function signature and pass `onUnflag` to `FlagButton`:

```typescript
function PlaylistRow({
  song,
  isOwnSong,
  isAdmin,
  userFlagged,
  onFlag,
  onUnflag,
  isReplay,
}: PlaylistRowProps): ReactNode {
```

In the JSX:

```tsx
<FlagButton
  songId={song.id}
  isOwnSong={isOwnSong}
  userFlagged={userFlagged}
  onFlag={onFlag}
  onUnflag={onUnflag}
/>
```

**Step 2: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: PASS — all consumers now provide the `onUnflag` prop

**Step 3: Commit**

```bash
git add packages/web/src/routes/_app/playlist.tsx
git commit -m "feat(web): wire unflag mutation into playlist page"
```

---

## Task 8: Final verification

**Files:** None (verification only)

**Step 1: Run all tests**

Run: `bun test packages/server/src`
Expected: All tests pass including the new `internal.unflag.test.ts`

**Step 2: Type-check all packages**

Run: `pnpm -r typecheck`
Expected: No errors

**Step 3: Lint all packages**

Run: `pnpm lint`
Expected: No errors (run `pnpm lint:fix` if needed)

**Step 4: Manual smoke test**

Start the dev servers: `pnpm dev`

Verify:
1. Navigate to `/voting` — flag button on a song (not your own) is clickable
2. Click the gray flag → flag modal appears → confirm → button turns red
3. Click the red flag → unflag modal appears ("Remove your flag?") → confirm → button turns gray
4. Navigate to `/playlist` — same toggle behavior works
5. Flag a song 5 times from different users → song gets suspended → even if one user unflags, song remains suspended

**Step 5: Commit any lint fixes**

If `pnpm lint:fix` made changes:

```bash
git add -A
git commit -m "style: auto-fix lint issues"
```

---

## Files Summary

| Action | File |
|--------|------|
| Modify | `packages/shared/src/types.ts` |
| Modify | `packages/server/src/routes/internal.ts` |
| Create | `packages/server/src/routes/internal.unflag.test.ts` |
| Modify | `packages/web/src/lib/flags.ts` |
| Create | `packages/web/src/components/UnflagModal.tsx` |
| Modify | `packages/web/src/components/FlagButton.tsx` |
| Modify | `packages/web/src/routes/_app/voting.tsx` |
| Modify | `packages/web/src/routes/_app/playlist.tsx` |
