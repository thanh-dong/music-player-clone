# c3-205: UI Components

> Part of [C3-2: Web App](../README.md)

## Overview

| Aspect | Value |
|--------|-------|
| **Code Location** | `packages/web/src/components/` |
| **Styling** | Tailwind CSS v4, dark theme |
| **Animation** | Framer Motion |
| **Icons** | Lucide React |

Shared presentational components used across pages. Includes the queue display, song submission form, modals, admin controls, and utility components.

## Component Catalog

### Core Components

| Component | File | Responsibility |
|-----------|------|----------------|
| AddSongSection | `AddSongSection.tsx` | Song submission (URL input, search, preview, playlist import) |
| PlaylistQueueSection | `PlaylistQueueSection.tsx` | Ranked queue with voting, flagging, admin actions |
| NowPlayingBar | `NowPlayingBar.tsx` | Fixed bottom bar (song info, play/pause, volume, status) |
| Sidebar | `Sidebar.tsx` | Navigation (dashboard, leaderboard, admin, logout) |
| AudioPlayer | `AudioPlayer.tsx` | Full-screen audio player view |
| SeekProgressBar | `SeekProgressBar.tsx` | Admin-only seek control on progress bar |
| AdminBroadcastControls | `AdminBroadcastControls.tsx` | Admin playback panel (play/pause/stop/next) |

### Modals & Overlays

| Component | File | Responsibility |
|-----------|------|----------------|
| FlagModal | `FlagModal.tsx` | Flag song with reason selection |
| UnflagModal | `UnflagModal.tsx` | Confirm unflag action |
| SkipModal | `SkipModal.tsx` | Lucky skip confirmation |
| ReplayConfirmModal | `ReplayConfirmModal.tsx` | Confirm replay of played song |
| ModalOverlay | `ModalOverlay.tsx` | Reusable backdrop + container |

### Action Buttons

| Component | File | Responsibility |
|-----------|------|----------------|
| FlagButton | `FlagButton.tsx` | Row action for flagging |
| BlockButton | `BlockButton.tsx` | Admin row action for blacklisting |
| LuckySkipButton | `LuckySkipButton.tsx` | Weekly skip button |

### Demo Components

| Component | File | Responsibility |
|-----------|------|----------------|
| DemoBanner | `DemoBanner.tsx` | Yellow banner when in demo mode |
| GuidedDemoDriver | `GuidedDemoDriver.tsx` | driver.js tour overlay |
| GuidedDemoFlowPicker | `GuidedDemoFlowPicker.tsx` | Tour flow selection modal |

### Page Layout & Live Features

| Component | File | Responsibility |
|-----------|------|----------------|
| PageWrapper | `PageWrapper.tsx` | Shared page layout with weather badge and jamming dropdown |

**PageWrapper** wraps all app pages and provides:
- **Weather badge:** Fetches HCM weather from `wttr.in`, cached in localStorage (30-min TTL), displays emoji + temp
- **Jamming dropdown:** Shows active listeners count with animated green ping dot, dropdown list with stacked avatars and display names

Supporting hooks:
| Hook | File | Purpose |
|------|------|---------|
| `useWeather` | `hooks/useWeather.ts` | Fetches `wttr.in/Ho+Chi+Minh+City`, maps weather codes to emoji, auto-refresh 30min |
| `useListenerCount` | `hooks/useListenerCount.ts` | `useSyncExternalStore` on listener store, returns deduplicated list |
| `useListeners` | `hooks/useListeners.ts` | Emits `listener:join/leave` based on stream state changes, 2s debounce |
| `listener-store` | `lib/listener-store.ts` | Module-level store to catch broadcasts before components mount |

### Utility Components

| Component | File | Responsibility |
|-----------|------|----------------|
| Skeleton | `Skeleton.tsx` | Loading placeholder |
| Toggle | `Toggle.tsx` | Reusable toggle switch |

## Key Patterns

### AddSongSection

- YouTube URL input with paste detection
- Debounced search (500ms) with keyboard navigation (arrows + Enter)
- Live preview fetching before submission
- Playlist import for admins
- Daily quota enforcement with visual indicator

### PlaylistQueueSection

- Now-playing row pinned at top (green highlight)
- Songs ranked by votes (desc), played status, creation time
- Memoized `PlaylistQueueRow` for performance
- Optimistic vote toggle with animated scale effect
- Admin actions: remove, block, play specific song
- Replay confirm dialog for already-played songs

### NowPlayingBar

- Auto-activates on song change via `AUTO_START_AUDIO_EVENT`
- Volume persisted to localStorage
- Responsive layout (collapses info on mobile)
- Status badges: LIVE, PREPARING, STANDBY, LOADING

## Styling

- **Theme:** Dark theme with custom design tokens in `app.css`
- **Font:** Plus Jakarta Sans (Google Fonts)
- **Tailwind v4:** Utility-first classes, variant records stored as constants
- **Framer Motion:** Vote button scale animation, modal enter/exit

## Dependencies

| Depends On | Purpose |
|------------|---------|
| c3-201 Server Functions | Mutation callbacks (vote, flag, add, admin actions) |

| Depended By | Purpose |
|-------------|---------|
| c3-204 Pages | All page content |
| c3-206 Demo Mode | Tour target elements |
