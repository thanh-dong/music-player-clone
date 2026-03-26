# Admin Queue Reorder (Drag-and-Drop) Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** Allow admins to drag-and-drop reorder the playlist queue using Framer Motion's `Reorder` components, with a `sort_position` column that overrides vote-based sorting until daily reset.

**Architecture:** Add a `sort_position` nullable integer column to the `songs` table (V8 migration). A new `/admin/playlist/reorder` endpoint accepts an ordered array of song IDs and sets their positions. The `/playlist/today` and `getRankedSongs()` queries are modified to prioritize `sort_position` over vote-based sort. On the frontend, `PlaylistQueueSection` gains a reorder mode toggle (admin-only) that swaps the list rendering to Framer Motion `Reorder.Group`/`Reorder.Item` with debounced API persistence.

**Tech Stack:** Framer Motion v12 `Reorder` (already installed), Hono routes, bun:sqlite, Zod validation, TanStack Query + server functions, Socket.IO broadcasts.

---

### Task 1: Add V8 Migration — `sort_position` Column

**Files:**
- Modify: `packages/server/src/lib/db-schema.ts:121-168`

**Step 1: Add SCHEMA_V8 constant and migration block**

After line 123 (`const SCHEMA_V7 = ...`), add:

```typescript
const SCHEMA_V8 = `
  ALTER TABLE songs ADD COLUMN sort_position INTEGER;
`;
```

Then inside `runMigrations()`, after the V7 block (after line 167), add:

```typescript
  const v8 = db.prepare("SELECT version FROM _migrations WHERE version = 8").get();
  if (!v8) {
    db.exec(SCHEMA_V8);
    db.prepare("INSERT INTO _migrations (version) VALUES (8)").run();
  }
```

**Step 2: Verify migration runs**

Run: `pnpm --filter @music-player/server dev`
Expected: Server starts without errors, songs table now has `sort_position` column.

**Step 3: Commit**

```bash
git add packages/server/src/lib/db-schema.ts
git commit -m "feat: add V8 migration — sort_position column on songs table"
```

---

### Task 2: Add Shared Constant and Update `PlaylistResponse` Type

**Files:**
- Modify: `packages/shared/src/constants.ts:212-218` (end of file)
- Modify: `packages/shared/src/types.ts:153-157`

**Step 1: Add reorder debounce constant**

In `packages/shared/src/constants.ts`, at the end of the file (after line 218), add:

```typescript
// ── Queue reorder ─────────────────────────────────────────────────────
/** Debounce interval for saving reordered queue positions (ms) */
export const REORDER_SAVE_DEBOUNCE_MS = 300;
```

**Step 2: Add `is_custom_order` to `PlaylistResponse`**

In `packages/shared/src/types.ts`, modify the `PlaylistResponse` interface (lines 153-157) to add `is_custom_order`:

```typescript
export interface PlaylistResponse {
  songs: PlaylistSong[];
  is_fallback: boolean;
  fallback_date: string | null;
  is_custom_order: boolean;
}
```

**Step 3: Type-check to find all broken references**

Run: `pnpm -r typecheck`
Expected: Errors in `packages/server/src/routes/internal.ts` where `PlaylistResponse` objects are constructed without `is_custom_order`. Fix them:

In `packages/server/src/routes/internal.ts`, update all three `PlaylistResponse` constructions in the `/playlist/today` handler:

1. **Lines 1592-1596** (normal response): Add `is_custom_order` field. Determine value by checking if any row has a non-null `sort_position`. Add `s.sort_position` to the SELECT query and the `PlaylistRow` type:

```typescript
// Add to PlaylistRow type (around line 1544):
sort_position: number | null;

// Add s.sort_position to the SELECT clause (around line 1562):
// After: s.played,
// Add:   s.sort_position,

// In the response construction (around line 1592):
const isCustomOrder = rows.some((r) => r.sort_position !== null);
const response: PlaylistResponse = {
  songs,
  is_fallback: false,
  fallback_date: null,
  is_custom_order: isCustomOrder,
};
```

2. **Lines 1618-1622** (fallback response):
```typescript
const response: PlaylistResponse = {
  songs,
  is_fallback: true,
  fallback_date: yesterdayStr,
  is_custom_order: false,
};
```

3. **Lines 1626-1630** (empty response):
```typescript
const emptyResponse: PlaylistResponse = {
  songs: [],
  is_fallback: false,
  fallback_date: null,
  is_custom_order: false,
};
```

**Step 4: Type-check again**

Run: `pnpm -r typecheck`
Expected: PASS (no errors)

**Step 5: Commit**

```bash
git add packages/shared/src/constants.ts packages/shared/src/types.ts packages/server/src/routes/internal.ts
git commit -m "feat: add is_custom_order to PlaylistResponse, add REORDER_SAVE_DEBOUNCE_MS constant"
```

---

### Task 3: Modify Server Queries to Respect `sort_position`

**Files:**
- Modify: `packages/server/src/routes/internal.ts:1560-1582` (playlist/today ORDER BY)
- Modify: `packages/server/src/lib/broadcast.ts:22-30` (getRankedSongs ORDER BY)

**Step 1: Update `/playlist/today` ORDER BY**

In `packages/server/src/routes/internal.ts`, change the ORDER BY clause at line 1580 from:

```sql
ORDER BY is_skipped ASC, vote_count DESC, s.played ASC, s.created_at ASC
```

to:

```sql
ORDER BY is_skipped ASC,
         CASE WHEN s.sort_position IS NOT NULL THEN 0 ELSE 1 END ASC,
         CASE WHEN s.sort_position IS NOT NULL THEN s.sort_position ELSE 999999 END ASC,
         vote_count DESC, s.played ASC, s.created_at ASC
```

This ensures:
- Skipped songs still go to bottom
- Songs with `sort_position` come first in their manual order
- Songs without `sort_position` fall back to vote-based order

**Step 2: Update `getRankedSongs()` ORDER BY**

In `packages/server/src/lib/broadcast.ts`, change the ORDER BY at line 30 from:

```sql
ORDER BY vote_count DESC, s.played ASC, s.created_at ASC
```

to:

```sql
ORDER BY CASE WHEN s.sort_position IS NOT NULL THEN 0 ELSE 1 END ASC,
         CASE WHEN s.sort_position IS NOT NULL THEN s.sort_position ELSE 999999 END ASC,
         vote_count DESC, s.played ASC, s.created_at ASC
```

Also add `s.sort_position` to the SELECT clause (after `s.played` on line 25):

```sql
COUNT(DISTINCT v.user_id) AS vote_count, s.played, s.sort_position
```

Note: The `RankedSong` type in shared doesn't need `sort_position` — it's only used for SQL ordering, not exposed to the client.

**Step 3: Type-check and verify**

Run: `pnpm -r typecheck`
Expected: PASS

**Step 4: Commit**

```bash
git add packages/server/src/routes/internal.ts packages/server/src/lib/broadcast.ts
git commit -m "feat: playlist queries respect sort_position for manual queue ordering"
```

---

### Task 4: Add `/admin/playlist/reorder` Endpoint

**Files:**
- Modify: `packages/server/src/routes/internal.ts` (after remove-song route, around line 886)

**Step 1: Write the reorder endpoint**

After the remove-song route (line 886), add the reorder endpoint:

```typescript
// ── Admin: Reorder queue ──────────────────────────────────────────────

const reorderQueueSchema = z.object({
  session_id: z.string(),
  song_ids: z.array(z.number().int().positive()),
});

app.post("/admin/playlist/reorder", (c): Response => {
  const body = c.get("body");
  const [data, error] = validateBody(reorderQueueSchema, body, c);
  if (error) return error;

  const today = todayHCM();

  // Validate all song IDs belong to today's active songs
  const activeSongs = db
    .prepare(`SELECT id FROM songs WHERE date = ?1 AND status = 'active'`)
    .all(today) as Array<{ id: number }>;
  const activeIds = new Set(activeSongs.map((s) => s.id));

  for (const id of data.song_ids) {
    if (!activeIds.has(id)) {
      return c.json({ success: false, error: `Song ${id} not in today's active queue` }, 400);
    }
  }

  // Set sort_position for each song
  const updateStmt = db.prepare(
    `UPDATE songs SET sort_position = ?1 WHERE id = ?2 AND date = ?3`,
  );
  for (let i = 0; i < data.song_ids.length; i++) {
    updateStmt.run(i + 1, data.song_ids[i], today);
  }

  // Broadcast updated queue
  broadcastQueueUpdated(getRankedSongs());

  return c.json({ success: true });
});
```

**Step 2: Verify the route is behind admin middleware**

Check that the route prefix `/admin/playlist/reorder` falls under the existing admin middleware block. Look for where `adminMiddleware` is applied to `/admin/*` routes. The route starts with `/admin/` so it will be caught by the existing `app.use("/admin/*", authMiddleware, adminMiddleware)` guard.

**Step 3: Type-check**

Run: `pnpm -r typecheck`
Expected: PASS

**Step 4: Commit**

```bash
git add packages/server/src/routes/internal.ts
git commit -m "feat: add POST /admin/playlist/reorder endpoint"
```

---

### Task 5: Add Server Function for Reorder

**Files:**
- Modify: `packages/web/src/lib/admin.ts` (after `removeSong`, around line 104)

**Step 1: Add `reorderQueue` server function**

After the `removeSong` function (around line 104), add:

```typescript
const reorderQueueSchema = z.object({
  song_ids: z.array(z.number().int().positive()),
});

/**
 * Reorder the queue manually (admin only).
 */
export const reorderQueue = createServerFn({ method: "POST" })
  .inputValidator(reorderQueueSchema)
  .handler(async ({ data }): Promise<void> => {
    const sessionId = getCookie("session_id");

    if (!sessionId) {
      throw new Error("Not authenticated");
    }

    await forwardToServer<void>("/admin/playlist/reorder", {
      session_id: sessionId,
      ...data,
    });
  });
```

**Step 2: Type-check**

Run: `pnpm -r typecheck`
Expected: PASS

**Step 3: Commit**

```bash
git add packages/web/src/lib/admin.ts
git commit -m "feat: add reorderQueue server function"
```

---

### Task 6: Clear `sort_position` on Daily Reset

**Files:**
- Modify: `packages/server/src/lib/reset-scheduler.ts:156-210`

**Step 1: Add sort_position reset to `runDailyReset()`**

In `runDailyReset()`, after the archive step (after line 184, `JSON.stringify(rows)`), add:

```typescript
  // 2b. Clear manual queue order
  db.prepare("UPDATE songs SET sort_position = NULL WHERE date = ?1").run(today);
```

**Step 2: Type-check**

Run: `pnpm -r typecheck`
Expected: PASS

**Step 3: Commit**

```bash
git add packages/server/src/lib/reset-scheduler.ts
git commit -m "feat: clear sort_position on daily queue reset"
```

---

### Task 7: Update `PlaylistQueueSection` — Reorder Mode UI

**Files:**
- Modify: `packages/web/src/components/PlaylistQueueSection.tsx`

This is the largest task. It modifies the `PlaylistQueueSection` component to add reorder mode.

**Step 1: Add imports**

At the top of the file, add/update imports:

```typescript
import { REORDER_SAVE_DEBOUNCE_MS } from "@music-player/shared";
import { Reorder } from "framer-motion";
import { ArrowUpDown, ChevronUp, Disc3, GripVertical, Info, Loader2, Trash2 } from "lucide-react";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
```

Add import for the new server function:

```typescript
import { reorderQueue, removeSong } from "../lib/admin.js";
```

Note: `removeSong` is already imported from `../lib/admin.js`. Just add `reorderQueue` to that import.

**Step 2: Add reorder mode state and debounced save**

Inside `PlaylistQueueSection`, after the existing state declarations (around line 122), add:

```typescript
const [isReorderMode, setIsReorderMode] = useState(false);
const [reorderedSongs, setReorderedSongs] = useState<PlaylistSong[]>([]);
const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

// Sync reorderedSongs when queueSongs changes (new data from server)
useEffect(() => {
  if (!isReorderMode) return;
  setReorderedSongs(queueSongs);
}, [isReorderMode, queueSongs]);

// Cleanup save timer on unmount
useEffect(() => {
  return () => {
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
    }
  };
}, []);

const handleReorder = useCallback(
  (newOrder: PlaylistSong[]): void => {
    setReorderedSongs(newOrder);

    // Debounced save to server
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = setTimeout(() => {
      saveTimerRef.current = null;
      const allIds = nowPlayingSong
        ? [nowPlayingSong.id, ...newOrder.map((s) => s.id)]
        : newOrder.map((s) => s.id);
      reorderQueue({ data: { song_ids: allIds } });
    }, REORDER_SAVE_DEBOUNCE_MS);
  },
  [nowPlayingSong],
);

const enterReorderMode = useCallback((): void => {
  setIsReorderMode(true);
  setReorderedSongs(queueSongs);
}, [queueSongs]);

const exitReorderMode = useCallback((): void => {
  setIsReorderMode(false);
  setReorderedSongs([]);
  if (saveTimerRef.current) {
    clearTimeout(saveTimerRef.current);
    saveTimerRef.current = null;
  }
}, []);
```

**Step 3: Update the header section**

Replace the header `div` (lines 208-214) with:

```tsx
{/* Header */}
<div className="flex items-center justify-between">
  <span className="font-jakarta text-sm font-bold text-text-primary">Playlist Queue</span>
  <div className="flex items-center gap-2">
    {isReorderMode ? (
      <div className="flex items-center gap-1.5 rounded-md bg-yellow-accent px-2.5 py-1">
        <GripVertical size={12} className="text-page-bg" />
        <span className="text-[11px] font-semibold text-page-bg">Reorder Mode</span>
      </div>
    ) : (
      <div className="flex items-center gap-1.5 rounded-md bg-green-accent px-2.5 py-1">
        <ArrowUpDown size={12} className="text-page-bg" />
        <span className="text-[11px] font-semibold text-page-bg">
          {data?.is_custom_order ? "Custom Order" : "Sort by Votes"}
        </span>
      </div>
    )}
    {isAdmin && (
      <button
        type="button"
        onClick={isReorderMode ? exitReorderMode : enterReorderMode}
        className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
          isReorderMode
            ? "bg-yellow-accent text-page-bg hover:opacity-90"
            : "bg-surface-elevated text-text-secondary hover:bg-border"
        }`}
      >
        {isReorderMode ? "Done" : "Reorder"}
      </button>
    )}
  </div>
</div>
```

**Step 4: Update queue container styling for reorder mode**

Update the outer `div` (line 203-206) to show amber border in reorder mode:

```tsx
<div
  data-demo-target="playlist-queue"
  className={`flex flex-col gap-2 rounded-xl bg-surface p-5 overflow-hidden transition-all ${
    isReorderMode ? "ring-2 ring-yellow-accent/50" : ""
  }`}
>
```

**Step 5: Update the queue songs list rendering**

Replace the queue songs `AnimatePresence` block (lines 286-314) with a conditional that renders `Reorder.Group` in reorder mode:

```tsx
{/* Numbered queue */}
{isReorderMode ? (
  <Reorder.Group
    axis="y"
    values={reorderedSongs}
    onReorder={handleReorder}
    className="flex flex-col gap-0.5"
  >
    {reorderedSongs.map((song, index) => (
      <Reorder.Item key={song.id} value={song} className="list-none">
        <PlaylistQueueRow
          song={song}
          rank={index + 1}
          isOwnSong={song.added_by === userId}
          userVoted={song.user_voted}
          isAdmin={isAdmin}
          userFlagged={song.user_flagged}
          isPlayPending={pendingSongId === song.id}
          isNowPlaying={false}
          isReorderMode={true}
          onVote={handleVote}
          onFlag={handleFlag}
          onUnflag={handleUnflag}
        />
      </Reorder.Item>
    ))}
  </Reorder.Group>
) : (
  <AnimatePresence initial={false}>
    {queueSongs.map((song, index) => (
      <motion.div
        key={song.id}
        layoutId={String(song.id)}
        layout
        transition={{ duration: 0.3, ease: "easeInOut" }}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
      >
        <PlaylistQueueRow
          song={song}
          rank={index + 1}
          isOwnSong={song.added_by === userId}
          userVoted={song.user_voted}
          isAdmin={isAdmin}
          userFlagged={song.user_flagged}
          isPlayPending={pendingSongId === song.id}
          isNowPlaying={false}
          isReorderMode={false}
          onPlay={isAdmin ? handlePlaySong : undefined}
          onVote={handleVote}
          onFlag={handleFlag}
          onUnflag={handleUnflag}
          onRemove={isAdmin ? handleRemove : undefined}
        />
      </motion.div>
    ))}
  </AnimatePresence>
)}
```

**Step 6: Update `PlaylistQueueRow` to support reorder mode**

Add `isReorderMode` prop to `PlaylistQueueRowProps`:

```typescript
interface PlaylistQueueRowProps {
  song: PlaylistSong;
  rank: number;
  isOwnSong: boolean;
  userVoted: boolean;
  isAdmin: boolean;
  userFlagged: boolean;
  isPlayPending: boolean;
  isNowPlaying: boolean;
  isReorderMode?: boolean;
  onPlay?: (song: PlaylistSong) => void;
  onVote: (songId: number) => void;
  onFlag: (songId: number, reason?: string) => void;
  onUnflag: (songId: number) => void;
  onRemove?: (songId: number) => void;
}
```

Update the destructured parameters to include `isReorderMode = false`.

In the row rendering, make these changes:

1. **Add drag handle** — Before the rank number, show a grip icon when in reorder mode:

```tsx
{isReorderMode && (
  <GripVertical size={14} className="shrink-0 cursor-grab text-text-muted active:cursor-grabbing" />
)}
```

2. **Dim vote button in reorder mode** — When `isReorderMode` is true, add `pointer-events-none opacity-40` to the vote button wrapper:

```tsx
<div className={`flex w-[60px] justify-end ${isReorderMode ? "pointer-events-none opacity-40" : ""}`} onClick={(e) => e.stopPropagation()}>
```

3. **Hide action buttons in reorder mode** — When `isReorderMode` is true, hide the remove/flag/block buttons column:

```tsx
{!isReorderMode && (
  <div
    className="flex w-[88px] shrink-0 items-center gap-1"
    onClick={(e) => e.stopPropagation()}
  >
    {/* ... existing remove/flag/block buttons ... */}
  </div>
)}
```

4. **Disable row click in reorder mode** — Update `handleRowClick`:

```typescript
function handleRowClick(): void {
  if (isReorderMode) return;
  if (onPlay && !isPlayPending) {
    onPlay(song);
  }
}
```

**Step 7: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: PASS

**Step 8: Commit**

```bash
git add packages/web/src/components/PlaylistQueueSection.tsx
git commit -m "feat: add admin drag-and-drop queue reorder mode"
```

---

### Task 8: Ensure `yellow-accent` CSS Color Exists

**Files:**
- Check: `packages/web/src/styles.css` or `tailwind.config.ts` or `app.css`

**Step 1: Search for existing yellow-accent color definition**

Search the codebase for `yellow-accent` in CSS/Tailwind config. It's already used in the codebase (see `PlaylistQueueSection.tsx` line 437 — `text-yellow-accent`), so the color variable should already exist. Verify it's defined.

If it exists: no action needed.
If missing: add `--color-yellow-accent: #F5A623;` (or similar amber/gold) to the CSS custom properties alongside the existing `--color-green-accent`.

**Step 2: Commit (only if changes were needed)**

```bash
git add packages/web/src/styles.css  # or wherever the color is defined
git commit -m "feat: ensure yellow-accent color defined for reorder mode"
```

---

### Task 9: Final Verification

**Step 1: Type-check all packages**

Run: `pnpm -r typecheck`
Expected: PASS with zero errors

**Step 2: Lint all packages**

Run: `pnpm lint`
Expected: PASS (run `pnpm lint:fix` if there are auto-fixable issues)

**Step 3: Run server tests**

Run: `bun test packages/server/src`
Expected: All existing tests pass. The migration adds a nullable column so existing test data is unaffected.

**Step 4: Run web tests**

Run: `pnpm test:web`
Expected: All existing tests pass. If any fail due to `is_custom_order` missing from mock data, update the mock to include `is_custom_order: false`.

**Step 5: Manual smoke test**

1. Start both servers: `pnpm dev`
2. Log in as admin
3. Verify "Reorder" button appears next to "Sort by Votes" badge
4. Click "Reorder" — verify amber ring/border, badge changes to "Reorder Mode", drag handles appear
5. Drag a song to a new position — verify smooth animation
6. Wait 300ms — verify the order persists (refresh page, order should stick)
7. Log in as non-admin in another browser — verify no "Reorder" button, but songs show in the custom order with "Custom Order" badge
8. Click "Done" — verify reorder mode exits
9. Navigate to another page and back — verify reorder mode is off

**Step 6: Commit any remaining fixes**

```bash
git add -A
git commit -m "fix: address review feedback from queue reorder feature"
```
