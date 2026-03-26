# Task 42 — Admin Queue Reorder (Drag-and-Drop)

**Phase:** 6 — Admin Controls
**Depends on:** —
**Blocks:** —
**Branch:** `feat/42-admin-queue-reorder`

---

## Goal

Allow admins to manually reorder the playlist queue via drag-and-drop using Framer Motion's `Reorder` components. When an admin enters "Reorder Mode", they can drag songs to set a custom play order that overrides vote-based sorting for the rest of the day. The manual order resets on daily queue reset.

---

## UI: Playlist Queue Section (`/`)

### Reorder Mode Toggle (admin-only)

- New "Reorder" button next to the "Sort by Votes" badge — only rendered for `isAdmin`
- Clicking enters **Reorder Mode**:
  - Queue section gets a visible amber border/outline highlight
  - Badge swaps from "Sort by Votes" (green) → "Reorder Mode" (amber)
  - Button text changes from "Reorder" → "Done"
  - Drag handles (`GripVertical` icon from lucide) appear on each row
  - Now-playing song stays pinned at top, not draggable
- Clicking "Done" exits reorder mode
- Navigating away auto-exits reorder mode (local `useState`, resets on unmount)

### Reorder Mode Rendering

- **Normal mode:** Current `AnimatePresence` rendering (unchanged)
- **Reorder mode:** Conditionally renders `Reorder.Group` + `Reorder.Item` instead
  - `Reorder.Group` axis="y", values = queue songs (excluding now-playing)
  - `Reorder.Item` wraps each row, value = song object (keyed by id)
  - Vote buttons visible but dimmed/non-interactive in reorder mode
- On drag completion, debounce (300ms) API call with new song ID order
- After successful API response, no re-fetch needed — local state already reflects new order

### Non-Admin View

- Non-admins never see the Reorder button
- When manual order is active (server returns `is_custom_order: true`), badge shows "Custom Order" (amber) instead of "Sort by Votes"
- Songs render in the server-provided order

---

## Server Routes

### New Endpoint

```
POST /internal/admin/playlist/reorder
Body: { song_ids: number[] }     // ordered array of active song IDs
Auth: adminMiddleware
Response: { success: true }
```

- Validates all song IDs belong to today's active songs
- Sets `sort_position = index + 1` for each song in order
- Broadcasts `queue:updated` via Socket.IO

### Modified Queries

- `/playlist/today` ORDER BY: `CASE WHEN sort_position IS NOT NULL THEN sort_position ELSE 999999 END ASC, vote_count DESC, played ASC, created_at ASC`
- `getRankedSongs()` in broadcast.ts: same ORDER BY change
- Response adds `is_custom_order: boolean` field to `PlaylistResponse`

### V8 Migration

```sql
ALTER TABLE songs ADD COLUMN sort_position INTEGER DEFAULT NULL;
```

### Daily Reset

- `reset-scheduler.ts`: Add `UPDATE songs SET sort_position = NULL WHERE date = ?` to daily reset logic

---

## Performance Constraints

- `Reorder.Group` only mounted when reorder mode is active (conditional render)
- Debounce API calls (300ms) to avoid spam during rapid drags
- No global state — reorder mode is local `useState` in `PlaylistQueueSection`
- No new dependencies — uses existing framer-motion v12 `Reorder` components

---

## Acceptance Criteria

- [ ] Admin sees "Reorder" button next to "Sort by Votes" badge
- [ ] Non-admins never see the "Reorder" button
- [ ] Clicking "Reorder" enters reorder mode with clear visual indicators (amber border, badge change)
- [ ] Drag handles appear on each queue row in reorder mode
- [ ] Now-playing song stays pinned at top, not draggable
- [ ] Dragging songs reorders them with smooth animation
- [ ] New order is persisted via `/admin/playlist/reorder` API (debounced)
- [ ] All clients see the new order via Socket.IO `queue:updated` broadcast
- [ ] Non-admins see "Custom Order" badge when manual order is active
- [ ] `getRankedSongs()` respects `sort_position` for auto-advance
- [ ] Manual order resets on daily queue reset
- [ ] Navigating away exits reorder mode
- [ ] V8 migration adds `sort_position` column
- [ ] No new dependencies added
- [ ] Typecheck passes (`pnpm -r typecheck`)
