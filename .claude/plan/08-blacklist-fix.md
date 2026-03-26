# Blacklist Feature — Fix Plan

**Date:** 2026-02-27
**Report:** `.claude/reports/08-blacklist-report.md`
**Bug description:** Fix all known issues documented in the implementation report

---

## Root Cause Summary

Three fixable issues were identified in the report's "Known Issues / Follow-up" section:

1. **Per-row unblock pending state** — `unblockMutation.isPending` is a single boolean, so clicking the X button on any blocked song disables ALL X buttons simultaneously. Only the clicked song's button should show the disabled/pending state.

2. **Genre case normalization inconsistency** — `DELETE FROM blocked_genres WHERE genre = ?1` uses exact match while enforcement uses `LOWER(genre) = LOWER(?1)`. If an admin blocks `"Rock"` but the UI somehow sends `"rock"` to unblock, the delete silently no-ops. Should normalize consistently.

3. **`DEFAULT_GENRE_LIST` inline in UI** — The genre list is hardcoded in `packages/web/src/routes/_app/admin/blacklist.tsx`. It belongs in `packages/shared/src/constants.ts` so it can be reused server-side for validation (e.g., rejecting unknown genres).

---

## Design Reference

**Design file:** `designs/screen-6-blacklist.pen`
**Plan file:** `.claude/plan/08-blacklist.md`

No design changes required for these fixes — they are behavioral/structural only.

---

## Fix Task 1: Per-row unblock pending state

**File:** `packages/web/src/routes/_app/admin/blacklist.tsx`

**Problem:** `unblockMutation.isPending` disables all unblock buttons when any unblock is in-flight. UX should show pending state only on the specific row being unblocked.

**Change:** Replace the single `useMutation` with per-row pending tracking via a `useState<string | null>` for `pendingUnblockId`. On click, set `pendingUnblockId = song.youtube_id`. On success/settle, clear it. Each button checks `pendingUnblockId === song.youtube_id` for its disabled state.

**Before:**
```tsx
const unblockMutation = useMutation({
  mutationFn: (youtube_id: string) => unblockSong({ data: { youtube_id } }),
  onSuccess: () => {
    queryClient.invalidateQueries({ queryKey: ["blacklisted-songs"] });
  },
  onError: (err: Error) => {
    console.error("Failed to unblock song:", err);
  },
});
// ...
<button
  onClick={() => unblockMutation.mutate(song.youtube_id)}
  disabled={unblockMutation.isPending}
```

**After:**
```tsx
const [pendingUnblockId, setPendingUnblockId] = useState<string | null>(null);

const unblockMutation = useMutation({
  mutationFn: (youtube_id: string) => unblockSong({ data: { youtube_id } }),
  onSuccess: () => {
    queryClient.invalidateQueries({ queryKey: ["blacklisted-songs"] });
  },
  onError: (err: Error) => {
    console.error("Failed to unblock song:", err);
  },
  onSettled: () => {
    setPendingUnblockId(null);
  },
});
// ...
<button
  onClick={() => {
    setPendingUnblockId(song.youtube_id);
    unblockMutation.mutate(song.youtube_id);
  }}
  disabled={pendingUnblockId === song.youtube_id}
```

**Expected result:** Only the clicked song's X button shows disabled state during the mutation.

---

## Fix Task 2: Genre case normalization in DELETE

**File:** `packages/server/src/routes/internal.ts`

**Problem:** The `genres/set` unblock path uses `DELETE FROM blocked_genres WHERE genre = ?1` (exact match). The block path stores genre in original case. If there's ever a mismatch between stored case and the value sent to unblock, the delete silently no-ops.

**Change:** Normalize to `LOWER()` match in the DELETE:

**Before:**
```typescript
db.prepare("DELETE FROM blocked_genres WHERE genre = ?1").run(data.genre);
```

**After:**
```typescript
db.prepare("DELETE FROM blocked_genres WHERE LOWER(genre) = LOWER(?1)").run(data.genre);
```

**Expected result:** Genre unblocking is case-insensitive and consistent with the enforcement path.

---

## Fix Task 3: Move DEFAULT_GENRE_LIST to shared constants

**Files:**
- Modify: `packages/shared/src/constants.ts` — add `DEFAULT_GENRE_LIST`
- Modify: `packages/web/src/routes/_app/admin/blacklist.tsx` — import from shared instead of inline

**Change:**

In `packages/shared/src/constants.ts`, add:
```typescript
export const DEFAULT_GENRE_LIST = [
  "Pop", "Rock", "Hip-Hop", "R&B", "Electronic", "Jazz", "Classical",
  "Country", "Metal", "Heavy Metal", "Death Metal", "Reggae", "Reggaeton",
  "K-Pop", "J-Pop", "Latin", "Indie", "Alternative", "Folk", "Blues",
] as const;
```

In `blacklist.tsx`, remove the inline `DEFAULT_GENRE_LIST` and import from shared:
```typescript
import { DEFAULT_GENRE_LIST } from "@music-player/shared";
```

**Expected result:** Genre list defined once in shared, importable by both web and server packages.

---

## Verification Steps

1. `pnpm -r typecheck` — no type errors
2. `pnpm lint` — no lint errors
3. `bun test packages/server/src` — all tests pass
