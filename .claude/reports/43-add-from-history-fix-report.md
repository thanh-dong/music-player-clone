# Fix Report: Add "Add All" Button for Admin Role on History Page

## Bug Description
History page lacked a bulk "Add All" button for admins — only per-song `+` buttons existed.

## Root Cause
New feature addition. `SnapshotPanel` had no admin-awareness and no bulk action.

## Fix Tasks Completed

### Task 1: Expose `isAdmin` to `SnapshotPanel` ✅
- `HistoryPage` now reads `user` from `Route.useRouteContext()`
- Derives `isAdmin = user?.is_admin ?? false`
- Passes `isAdmin` prop to `SnapshotPanel`
- `SnapshotPanelProps` updated with `isAdmin: boolean`

### Task 2: "Add All" button in `SnapshotPanel` header ✅
- Added `useQueryClient` to invalidate `["songs", "today-count"]` after bulk add
- Added `addAllPending`, `addAllDone`, `addAllError` state
- `handleAddAll` async function: iterates songs sequentially, calls `addSong` for each, catches errors
- Button renders only when `isAdmin && snapshot.songs.length > 0`
- Button styled with `bg-green-accent/10 text-green-accent` to distinguish from per-song buttons
- Visual states: idle (`<ListPlus>` + "Add All"), pending (`<Loader2>` + "Adding..."), done (`<Check>` + "Done" for 2s)
- Error message renders below header if any add fails
- Admin bypass: button not gated by `isAtLimit` check
- Added `ListPlus` to lucide-react imports

## Design Fidelity Notes
No `.pen` design file. Button uses `bg-green-accent/10 text-green-accent hover:bg-green-accent/20` — consistent with the green accent token used throughout the codebase for positive/additive actions.

## Files Modified
- `packages/web/src/routes/_app/history.tsx` — added `ListPlus` + `useQueryClient` imports, `isAdmin` prop through `HistoryPage` → `SnapshotPanel`, bulk add state + handler + button in `SnapshotPanel`

## Verification Results
- `pnpm --filter @music-player/web typecheck` — no new errors in `history.tsx` (pre-existing vitest/testing-library test-file errors only)
- `pnpm lint:fix` — passed, Biome reformatted 3 files (including history.tsx ternary condensed)
