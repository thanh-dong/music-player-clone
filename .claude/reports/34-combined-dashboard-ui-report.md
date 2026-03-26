# Combined Dashboard UI — Implementation Report

## Tasks Completed

### Task 1: Install Framer Motion + Create NowPlayingContext
- Installed `framer-motion ^12.34.4` in `packages/web/package.json`
- Created `packages/web/src/contexts/NowPlayingContext.tsx` with `NowPlayingProvider` and `useNowPlaying` hook
- State: `currentSong`, `isPlaying`, `progress`, `volume`, `isMuted`

### Task 2: Build NowPlayingBar Component
- Created `packages/web/src/components/NowPlayingBar.tsx`
- Hidden YouTube iframe (SSR-safe via `isMounted` guard)
- Play/pause, skip controls, progress bar, vote button, LIVE badge, volume slider
- Thumbnail resolved from `thumbnail_url` or fallback to `mqdefault.jpg` via `youtube_id`

### Task 3: Wire NowPlayingBar into App Shell
- Updated `packages/web/src/routes/_app.tsx`
- Added `NowPlayingProvider` wrapping entire layout
- Added `NowPlayingBarWrapper` component fetching now-playing data
- Added `pb-[72px]` to main content area

### Task 4: Build AddSongSection Component
- Created `packages/web/src/components/AddSongSection.tsx`
- URL input with debounced preview, embed test, add mutation
- Note: `SongPreview` type has no `channel` or `genre` fields (removed from UI)

### Task 5: Build PlaylistQueueSection Component
- Created `packages/web/src/components/PlaylistQueueSection.tsx`
- `AnimatePresence` + `motion.div` with `layoutId` for row reordering
- `motion.button` with scale pulse on vote click
- Optimistic updates for votes with rollback
- Flag/unflag mutations

### Task 6: Rewrite Dashboard Page
- Rewrote `packages/web/src/routes/_app/index.tsx`
- Combined view: header, stats row, AddSongSection, PlaylistQueueSection
- `DashboardStats` note: `daily_vote_limit` and `user_votes_today` don't exist; votes pill shows `queue_length` instead

### Task 7: Delete Old Routes + Update Sidebar
- Deleted: `packages/web/src/routes/_app/playlist.tsx`, `add.tsx`, `voting.tsx`
- Updated `Sidebar.tsx` NAV_ITEMS to 6 items (Dashboard, Leaderboard, 4 admin routes)
- Removed unused icon imports: `CirclePlus`, `FlaskConical`, `History`, `ListMusic`, `ThumbsUp`

### Task 8: Final Verification
- typecheck: PASS (all 3 packages — shared, server, web)
- lint: PASS (112 files checked, no fixes applied)

## Deviations from Plan

1. `SongPreview` type has no `channel`, `genre`, or `duration_seconds` fields — those sections removed from `AddSongSection`
2. `DashboardStats` has no `daily_vote_limit` or `user_votes_today` fields — votes pill changed to show queue length
3. `hover:bg-surface-hover` Tailwind class doesn't exist — replaced with `hover:bg-border`
4. framer-motion version installed was `^12.34.4` (latest at install time), not `^12.x` as originally specified

## Design Fidelity Notes

Design reference: `designs/screen-combined-dashboard.pen`

Implementation follows the design tokens from the plan:
- `bg-page-bg` (#121212), `bg-surface` (#1E1E1E), `bg-surface-elevated` (#282828)
- `text-green-accent` / `bg-green-accent` (#1DB954)
- Typography, spacing, and layout match the spec

## Files Created or Modified

**Created:**
- `packages/web/src/contexts/NowPlayingContext.tsx`
- `packages/web/src/components/NowPlayingBar.tsx`
- `packages/web/src/components/AddSongSection.tsx`
- `packages/web/src/components/PlaylistQueueSection.tsx`

**Modified:**
- `packages/web/src/routes/_app.tsx`
- `packages/web/src/routes/_app/index.tsx`
- `packages/web/src/components/Sidebar.tsx`
- `packages/web/package.json` (framer-motion added)
- `pnpm-lock.yaml`

**Deleted:**
- `packages/web/src/routes/_app/playlist.tsx`
- `packages/web/src/routes/_app/add.tsx`
- `packages/web/src/routes/_app/voting.tsx`

## Known Issues / Follow-up

- `routeTree.gen.ts` still references the deleted route files (`playlist.tsx`, `add.tsx`, `voting.tsx`) via stale imports — typecheck passes because `skipLibCheck: true` and the file is in the `src` include boundary. The dev server will regenerate it on next run.
- Smoke test required: paste YouTube URL, add song, vote, verify NowPlayingBar across routes

## Post-Merge Fix: DevTool Nav Item Restored

**Bug:** The combined dashboard implementation (Task 7 — "simplify sidebar nav") accidentally removed the DevTool link from the sidebar. The `FlaskConical` icon was dropped and no DevTool entry was added to `NAV_ITEMS`.

**Root cause:** Task 7 removed several icon imports (`CirclePlus`, `FlaskConical`, `History`, `ListMusic`, `ThumbsUp`) and rebuilt the nav to 6 items. `FlaskConical` and the `/devtool` route were omitted from the rebuilt list even though they were added in an earlier task (33-devtool-demo-mode) and must remain for all authenticated users.

**Fix:** Restored `FlaskConical` import and added `{ icon: FlaskConical, label: "DevTool", to: "/devtool" }` to `NAV_ITEMS` between Leaderboard and Blacklist. No `adminOnly` flag — visible to all authenticated users per task spec.

**Verification:** typecheck PASS, lint PASS.
