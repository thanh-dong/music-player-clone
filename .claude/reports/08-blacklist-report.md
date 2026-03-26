# Blacklist & Genre Control — Implementation Report

**Plan:** `.claude/plan/08-blacklist.md`
**Date:** 2026-02-27

---

## Tasks Completed

### Task 1: Shared types ✅
Added `BlacklistedSong`, `BlockedGenre`, `BlockSongResult`, `GenreBlockResult` interfaces to `packages/shared/src/types.ts`. All fields typed exactly per spec with `reason: string | null`.

**Commit:** `6fd8388`

---

### Task 2: Server routes ✅
Added 5 admin routes to `packages/server/src/routes/internal.ts`, protected by existing `authMiddleware + adminMiddleware`:
- `POST /admin/blacklist/songs/list`
- `POST /admin/blacklist/songs/add`
- `POST /admin/blacklist/songs/remove`
- `POST /admin/blacklist/genres/list`
- `POST /admin/blacklist/genres/set`

Created `packages/server/src/routes/internal.blacklist.test.ts` with 8 tests.

**Deviation:** Added `session_id` UUID validation to both list routes (not in plan) — this is an improvement providing defence-in-depth on top of authMiddleware.

**Fix applied during review:** The `genres/set` unblock path was missing the reinstatement of today's blacklisted songs — added `UPDATE songs SET status = 'active' WHERE date = ?1 AND LOWER(genre) = ?2 AND status = 'blacklisted'` in the `else` branch.

**Commits:** `143ab22`, `de6e183`

---

### Task 3: Web server functions ✅
Created `packages/web/src/lib/blacklist.ts` with 5 TanStack Start server functions: `fetchBlacklistedSongs`, `blockSong`, `unblockSong`, `fetchBlockedGenres`, `setGenreBlock`.

**Fix applied during review:** `unblockSong` return type corrected from `Promise<{ success: true }>` to `Promise<void>` — the server route returns no `data` key so `forwardToServer` returns `undefined` at runtime.

**Commits:** `f3c3c37`, `8112d6c`

---

### Task 4: Blacklist UI ✅
Replaced stub `packages/web/src/routes/_app/admin/blacklist.tsx` with full two-panel admin page:
- Left panel: blocked songs list with thumbnail, title, reason (red), meta, X unblock button
- Right panel: genre toggles (red=blocked, grey=allowed) + allowed genres chips
- "Block Song" modal with YouTube URL/ID, title, reason fields

**Deviations from plan:**
- Used canonical Tailwind v4 classes throughout (`w-105`, `h-5.5`, `px-4.5`, `translate-x-5`, `rounded-md`) instead of plan's arbitrary values (`w-[420px]`, etc.)
- `DEFAULT_GENRES` from shared (referenced in plan but doesn't exist) replaced with inline `DEFAULT_GENRE_LIST`
- `htmlFor`/`id` pairs added to all form labels (accessibility improvement)

**Fixes applied during review:**
1. `translate-x-[20px]` → `translate-x-5` (canonical class)
2. Added `beforeLoad` admin guard (checks `context.user?.is_admin` then `requireAdmin()`)
3. Fixed `bg-text-muted` → `bg-[#6A6A6A]` on toggle dot (semantic correctness)
4. Fixed `bg-[#333333]` → `bg-surface-hover` on thumbnail (design token)
5. Added `onError: console.error` to all 3 mutations
6. Fixed `React.FormEvent` → `FormEvent` with explicit import type

**Commits:** `4d0d83c`, `67bb073`, `5974596`

---

### Task 5: Blacklist enforcement at submission ✅
Modified `POST /songs/add` handler in `internal.ts`:
- Added `genre: z.string().optional()` to `addSongSchema`
- Added blacklisted song check (before duplicate check)
- Added blocked genre check (case-insensitive)

**Fix applied during review:** Moved both checks to run BEFORE the duplicate check (not after), ensuring the permanent blacklist constraint takes priority over transient same-day duplicates.

**Commits:** `4962f56`, `4a633c2`

---

### Task 6: Admin Block button on song cards ✅
Created `packages/web/src/components/BlockButton.tsx` — admin-only button using `blockSong` mutation with `Ban` icon.

Wired into:
- `packages/web/src/routes/_app/playlist.tsx` — next to FlagButton in PlaylistRow
- `packages/web/src/routes/_app/voting.tsx` — next to FlagButton in SongCard (with prop drilling through SongGrid)

**Fixes applied during review:**
1. Changed `["votes"]` invalidation key to `["songs-today"]` (voting page uses `["songs-today", filter]`, not `["votes"]`)
2. Fixed button order in voting.tsx (BlockButton after FlagButton, consistent with playlist.tsx)
3. Changed `["playlist"]` to `["playlist", "today"]` (specific key used by playlist page)
4. Added `import type { ReactNode }` and `: ReactNode` return types to all 6 component functions in voting.tsx

**Commits:** `65cee24`, `c91ff47`, `1602aba`

---

## Final Verification

- `pnpm -r typecheck`: ✅ 0 errors
- `pnpm lint`: ✅ 0 errors (46 files checked)
- `bun test packages/server/src`: ✅ 34 pass, 0 fail

---

## Files Created or Modified

| File | Status |
|---|---|
| `packages/shared/src/types.ts` | Modified (+27 lines) |
| `packages/server/src/routes/internal.ts` | Modified (+120 lines) |
| `packages/server/src/routes/internal.blacklist.test.ts` | Created |
| `packages/web/src/lib/blacklist.ts` | Created |
| `packages/web/src/routes/_app/admin/blacklist.tsx` | Modified (stub → 340 lines) |
| `packages/web/src/components/BlockButton.tsx` | Created |
| `packages/web/src/routes/_app/playlist.tsx` | Modified (BlockButton wired) |
| `packages/web/src/routes/_app/voting.tsx` | Modified (BlockButton wired, ReactNode types) |

---

## Design Fidelity Notes

- All arbitrary Tailwind values from the `.pen` design spec converted to canonical Tailwind v4 classes
- Color tokens (`bg-surface`, `bg-surface-elevated`, `bg-red-accent`, `text-text-primary`, etc.) used throughout
- Genre toggle animation uses `transition-transform` with `translate-x-5` / `translate-x-0.5` for smooth dot movement
- Two-panel layout matches design: `flex-1` left panel, `w-105` (420px) right panel
- Modal uses `w-120` (480px) per design spec

---

## Acceptance Criteria

- [x] Non-admin visiting `/admin/blacklist` redirected to `/` — `beforeLoad` guard added
- [x] Admin can block a song by YouTube ID or URL — Block Song modal with URL parser
- [x] Blocked song disappears from today's queue immediately — `UPDATE songs SET status = 'blacklisted'` on add
- [x] Blocked song rejected at submission — check in `POST /songs/add`
- [x] Admin can unblock a song — X button in blocked songs panel, reinstates today's queue
- [x] Admin can toggle genre blocks on/off — toggle pill in genre panel
- [x] Blocked genre songs rejected at submission — genre check in `POST /songs/add`
- [x] `pnpm -r typecheck` passes — ✅

---

## Known Issues / Follow-up

- No confirmation dialog on BlockButton: clicking Block on a song card directly fires the mutation with no "are you sure" step. FlagButton has a modal; BlockButton does not. This is a follow-up UX improvement.
- `blacklistSongsListSchema` / `blacklistGenresListSchema` validate `session_id` in the body but the value is never used (middleware already validates it). Creates minor inconsistency — other admin routes don't have this body schema.
- `unblockSong` return type is `Promise<void>` because `forwardToServer` returns `json.data` which is `undefined` for this route (server returns no `data` key). Functionally correct but slightly imprecise contract.

## Fixes Applied (2026-02-27)

**Fix plan:** `.claude/plan/08-blacklist-fix.md`

### Fix 1: Per-row unblock pending state ✅
`unblockMutation.isPending` was disabling all X buttons simultaneously. Added `pendingUnblockId: string | null` state — each unblock button now checks `pendingUnblockId === song.youtube_id` for its disabled state. `onSettled` clears `pendingUnblockId`.

**File:** `packages/web/src/routes/_app/admin/blacklist.tsx`

### Fix 2: Genre case normalization in DELETE ✅
`DELETE FROM blocked_genres WHERE genre = ?1` changed to `DELETE FROM blocked_genres WHERE LOWER(genre) = LOWER(?1)` to match the enforcement path's case-insensitive check.

**File:** `packages/server/src/routes/internal.ts`

### Fix 3: DEFAULT_GENRE_LIST moved to shared constants ✅
Extracted inline `DEFAULT_GENRE_LIST` from `blacklist.tsx` and added to `packages/shared/src/constants.ts` as `export const DEFAULT_GENRE_LIST = [...] as const`. UI now imports from `@music-player/shared`.

**Files:** `packages/shared/src/constants.ts`, `packages/web/src/routes/_app/admin/blacklist.tsx`

**Verification:**
- `pnpm -r typecheck`: ✅ 0 errors
- `pnpm lint`: ✅ 0 errors (46 files)
- `bun test packages/server/src`: ✅ 34 pass, 0 fail
