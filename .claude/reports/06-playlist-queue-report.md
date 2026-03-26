# Implementation Report: 06 — Playlist Queue + Daily Reset

**Plan:** `.claude/plan/06-playlist-queue.md`
**Date:** 2026-02-26

---

## Tasks Completed

### Task 1: Add shared types and constants
- **Files modified:** `packages/shared/src/types.ts`, `packages/shared/src/constants.ts`
- Added `PlaylistSong`, `PlaylistResponse`, `NowPlaying` interfaces to types.ts
- Added `PLAYLIST_POLL_INTERVAL_MS` (30s), `FALLBACK_PLAYLIST_LIMIT` (10), `HCM_TIMEZONE` constants
- Re-exported automatically via existing barrel `index.ts`

### Task 2: Add server routes
- **File modified:** `packages/server/src/routes/internal.ts`
- Added `POST /playlist/today` — returns ranked playlist with fallback to yesterday's history
- Added `POST /playlist/now-playing` — returns top-voted song
- Both routes are public (no auth middleware)
- Uses parameterized prepared statements, `{ success, data }` envelope

### Task 3: Add daily reset scheduler
- **File created:** `packages/server/src/lib/reset-scheduler.ts`
- `scheduleDailyReset()` — self-rescheduling setTimeout to midnight HCM
- `runDailyReset()` — snapshots ranked playlist to `history` table
- Exports `triggerManualReset` for testing
- **File modified:** `packages/server/src/index.ts` — wired up `scheduleDailyReset()` call

### Task 4: Add web server functions
- **File created:** `packages/web/src/lib/playlist.ts`
- `fetchTodayPlaylist` — proxies to `/playlist/today`
- `fetchNowPlaying` — proxies to `/playlist/now-playing`
- No auth required (public routes)

### Task 5: Implement playlist UI page
- **File modified:** `packages/web/src/routes/_app/playlist.tsx`
- Replaced stub with full implementation
- Components: `PlaylistHeader`, `PlaylistTableHead`, `PlaylistRow`, `VoteBadge`, `FallbackBanner`, `EmptyState`
- Reset countdown timer via `useEffect` + `setInterval(1000)`
- Auto-refresh via `useSuspenseQuery` with `refetchInterval: PLAYLIST_POLL_INTERVAL_MS`
- Top 3 ranks highlighted green via `rankVariants` Record
- Fallback banner shown when `is_fallback === true`

---

## Deviations from Plan

- `PlaylistHeader` does not use `songCount` prop — removed as unused since the design doesn't display a song count in the header
- Artist name column shows "-" since no artist data is available in the database schema
- Duration column shows "-:--" since no duration data is stored

---

## Design Fidelity

- **Layout:** Matches design — header with title/subtitle left, timer pill + sort button right; table with 6 columns (#, thumb, title, added by, duration, votes)
- **Colors:** All design tokens used correctly (`$green-accent` for top 3 ranks, `$surface` for rows, `$surface-elevated` for vote badges)
- **Typography:** Font families (Jakarta, Inter via default, JetBrains Mono via `font-mono`), sizes, and weights match design spec
- **Spacing:** Gap values, padding, and column widths match plan (32px rank, 48px thumb, fill title, 120px added-by, 80px duration, 80px votes)
- **Sort button:** Rendered as a static label (not interactive) since sorting is always by votes — matches design visual

---

## Verification

- `pnpm -r typecheck` — passes (all 3 packages)
- `pnpm -r lint` — passes (all 3 packages, zero warnings)

---

## Files Changed

| File | Action |
|---|---|
| `packages/shared/src/types.ts` | Modified — added 3 interfaces |
| `packages/shared/src/constants.ts` | Modified — added 3 constants |
| `packages/server/src/routes/internal.ts` | Modified — added 2 routes + imports |
| `packages/server/src/lib/reset-scheduler.ts` | Created |
| `packages/server/src/index.ts` | Modified — wired up scheduler |
| `packages/web/src/lib/playlist.ts` | Created |
| `packages/web/src/routes/_app/playlist.tsx` | Modified — full rewrite |
