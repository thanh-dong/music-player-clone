# Task 34 — Combined Dashboard UI

**Phase:** 5 — Quality of Life
**Depends on:** 33 (devtool-demo-mode)
**Branch:** `feat/34-combined-dashboard-ui`

---

## Goal

Consolidate the Dashboard, Playlist Queue, Add Song, and Voting screens into a single combined dashboard at `/`. Remove the now-separate `/playlist`, `/add`, and `/voting` routes entirely. Add a persistent `NowPlayingBar` component to the app shell (`_app.tsx`) so it appears on every screen (Dashboard, Leaderboard, Blacklist, Extension, admin pages). The YouTube player moves into the bar (audio-only with thumbnail — no visible video panel). The playlist queue supports inline voting with smooth Framer Motion slide animations when rows reorder by vote count.

---

## UI: Screen 34 — Combined Dashboard (`/`)

Design file: `designs/screen-combined-dashboard.pen`

### Layout

**Shell (`_app.tsx`):**
- `NowPlayingBar` fixed at bottom (72px height), full width, always visible across all routes
- Main content area gets `pb-[72px]` to avoid content hidden behind bar

**Dashboard page (`_app/index.tsx`):**
1. **Header row** — greeting ("Good afternoon!") + subtitle + right side: "Resets in" countdown badge + quota badge + votes-left badge
2. **Stats row** — 4 cards: Songs Today (green), Total Votes (white), Daily Quota (orange), Active Users (yellow)
3. **Add a Song section** (`AddSongSection` component) — URL input + "Add Song" button + preview card (thumbnail, title, channel, duration, genre) that appears after URL paste
4. **Playlist Queue section** (`PlaylistQueueSection` component) — "Playlist Queue" title + "Sort by Votes" button + table (# / thumb / TITLE / ADDED BY / DURATION / VOTES) with inline vote pill buttons

### NowPlayingBar Component

- Fixed bottom bar, `bg-surface` (`#1E1E1E`), top border (`$border`)
- **Left (300px):** 48×48 thumbnail + song title + artist + "by @username"
- **Center:** skip-back / play-pause button (green circle) / skip-forward + progress bar with timestamps
- **Right (300px):** vote button (chevron-up + count) + LIVE green dot indicator + volume slider
- Empty state: subtle "Nothing playing right now" message when queue is empty
- Reuses existing `YoutubePlayer.tsx` as a hidden iframe (audio only)
- Playback state managed via a new `NowPlayingContext` (current song, progress, play/pause) shared between the bar and dashboard

### Playlist Queue Animation

- Install `framer-motion` in `@music-player/web`
- Wrap `songsList` in `<AnimatePresence>`
- Each row is `<motion.div layoutId={song.id.toString()}>` — rows smoothly slide (~300ms ease) to new positions on reorder
- Vote button gets a quick scale pulse on click (immediate feedback before row moves)
- Sort order: vote count descending (matches "Sort by Votes" button)

### Sidebar

Reduce nav items to match design:
- Dashboard, Leaderboard, Blacklist, Extension
- Remove: Playlist, Add Song, Voting, History, DevTool links from main nav

---

## Deleted Routes

- `packages/web/src/routes/_app/playlist.tsx` — removed
- `packages/web/src/routes/_app/add.tsx` — removed
- `packages/web/src/routes/_app/voting.tsx` — removed

---

## New Components

| Component | Location | Purpose |
|---|---|---|
| `NowPlayingBar` | `components/NowPlayingBar.tsx` | Persistent bottom player bar |
| `NowPlayingContext` | `contexts/NowPlayingContext.tsx` | Shared playback state |
| `AddSongSection` | `components/AddSongSection.tsx` | Add song form + preview |
| `PlaylistQueueSection` | `components/PlaylistQueueSection.tsx` | Queue table + inline voting + animation |

---

## Dependencies

- Add `framer-motion` to `packages/web/package.json`

---

## Acceptance Criteria

- [ ] `/playlist`, `/add`, `/voting` routes are removed and no longer accessible
- [ ] Combined dashboard at `/` shows stats, add-song form, and playlist queue on one screen
- [ ] Add song form works identically to the old `/add` page (URL input, preview, submit)
- [ ] Inline vote buttons in queue table work (optimistic update, rollback on error)
- [ ] Queue rows animate smoothly with Framer Motion when vote count changes reorder them
- [ ] Vote button shows scale pulse on click
- [ ] `NowPlayingBar` is visible on all screens (Dashboard, Leaderboard, Blacklist, Extension, admin pages)
- [ ] `NowPlayingBar` shows current song thumbnail, title, artist, added-by
- [ ] Playback controls (play/pause, skip-back, skip-forward) work from the bar
- [ ] Progress bar updates in real time
- [ ] Volume slider works
- [ ] Vote button in the bar works (same song as now-playing)
- [ ] LIVE indicator visible when song is playing
- [ ] Empty state shown when nothing is playing
- [ ] YouTube player is hidden (audio only) — no visible video panel on dashboard
- [ ] Sidebar nav reduced to: Dashboard, Leaderboard, Blacklist, Extension
- [ ] Main content area has bottom padding so content is not hidden behind the bar
- [ ] Replay mode banners preserved in the queue section
- [ ] No TypeScript errors (`pnpm -r typecheck`)
- [ ] No lint errors (`pnpm -r lint`)
