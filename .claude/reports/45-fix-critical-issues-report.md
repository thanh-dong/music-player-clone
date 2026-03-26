# Implementation Report: Fix Critical Issues (45-fix-critical-issues)

## Tasks Completed

### Task 1: Global Error Boundary + Auth Loading State (C1, C2)
- **File:** `packages/web/src/routes/__root.tsx`
- Added `ErrorBoundary` class component wrapping `<Outlet />`
- Added `RootPending` spinner component as `pendingComponent` on the root route
- Changed `import type { ReactNode }` to `import { Component, type ReactNode }` for class component

### Task 2: OAuth Error Handling (C3)
- **File:** `packages/web/src/routes/auth/callback.tsx`
  - Missing code/state now redirects to `/login?error=auth_failed`
  - Catch block detects network errors (TypeError with "fetch") vs auth failures
  - Redirects with `?error=network_error` or `?error=auth_failed` accordingly
- **File:** `packages/web/src/routes/login.tsx`
  - Added `validateSearch` with zod schema for `error` param
  - Added `useSearch` to read `?error=` from URL
  - Added red error banner with contextual messages
  - `RightPanel` accepts `error?: string` prop

### Task 3: Internal API Error Handling (C4)
- **File:** `packages/web/src/lib/internal-api.ts`
  - Wrapped `fetch` in try/catch to detect `TimeoutError` and throw descriptive message
  - Non-OK responses now attempt JSON parse safely (wrapped in try/catch)
  - Error message falls back to `Internal API error (status ${res.status})` if body isn't JSON
  - Attaches `status` property to thrown error via `Object.assign`

### Task 4: Vote Race Condition (C5)
- **File:** `packages/web/src/components/PlaylistQueueRow.tsx`
  - Added `isVotePending: boolean` to `PlaylistQueueRowProps`
  - Updated `voteDisabled` to `isOwnSong || isVotePending`
- **File:** `packages/web/src/components/PlaylistQueueSection.tsx`
  - Passed `isVotePending={voteMutation.isPending}` to all 3 `<PlaylistQueueRow>` instances (now-playing, reorder mode, normal queue)

### Task 5: Socket.IO Error Handlers + CSS Gradient Variable (C6, C7)
- **File:** `packages/web/src/lib/socket.ts`
  - Added `connect_error` handler logging `err.message`
  - Added `disconnect` handler logging `reason`
  - Added `reconnect_failed` handler on `socket.io`
- **File:** `packages/web/src/styles/app.css`
  - Added `--gradient-page-bg-overlay` custom property using `color-mix()` with `--color-page-bg`
- **File:** `packages/web/src/routes/login.tsx`
  - Replaced hardcoded `rgba(18,18,18,...)` gradient with `var(--gradient-page-bg-overlay)`

### Task 6: AudioPlayer Design System Colors (C8)
- **File:** `packages/web/src/components/AudioPlayer.tsx`
  - `bg-black` → `bg-page-bg`
  - `bg-black/40`, `bg-black/50`, `bg-black/60` → `bg-overlay`
  - `hover:bg-black/50` → `hover:bg-overlay/80`
  - `text-white` → `text-text-primary`
  - `text-white/80` → `text-text-secondary`
  - `text-white/60`, `text-white/70` → `text-text-muted`
  - `text-red-400` → `text-red-accent`
  - `bg-white/20` (progress track) → `bg-border`
  - `from-black/80` → `from-overlay`

### Task 7: DemoBanner Design System Colors (C9)
- **File:** `packages/web/src/components/DemoBanner.tsx`
  - `bg-amber-500` → `bg-yellow-accent`
  - `text-amber-950` → `text-page-bg`
  - `bg-amber-700` → `bg-orange-accent`
  - `hover:bg-amber-800` → `hover:opacity-90`
  - `text-white` → `text-text-primary`

### Task 8: ARIA Combobox Attributes (C10)
- **File:** `packages/web/src/components/AddSongSection.tsx`
  - Input: added `role="combobox"`, `aria-expanded`, `aria-controls="song-search-listbox"`, `aria-haspopup="listbox"`, `aria-autocomplete="list"`
  - Dropdown div: added `id="song-search-listbox"`, `role="listbox"`, `aria-label="Search results"`
  - Loading div: added `aria-live="polite"` (removed `aria-label` — not supported on generic div per biome lint rule)
  - Result buttons: added `role="option"`, `aria-selected={index === activeResultIndex}`

## Deviations from Plan

- **Task 8 loading state:** The plan called for `aria-label="Searching..."` on the loading div, but biome's `useAriaPropsSupportedByRole` rule flagged this as invalid (aria-label not supported on plain divs without a role). Removed `aria-label`, kept only `aria-live="polite"` which is valid.
- **Task 2 login.tsx format:** Biome formatter required the gradient `<div>` to be on one line (self-closing). Fixed to comply.

## Design Fidelity Notes

No `.pen` design file referenced in this plan — all changes are functional bug fixes, not visual redesigns.

## Files Modified

- `packages/web/src/routes/__root.tsx`
- `packages/web/src/routes/auth/callback.tsx`
- `packages/web/src/routes/login.tsx`
- `packages/web/src/lib/internal-api.ts`
- `packages/web/src/lib/socket.ts`
- `packages/web/src/styles/app.css`
- `packages/web/src/components/PlaylistQueueSection.tsx`
- `packages/web/src/components/PlaylistQueueRow.tsx`
- `packages/web/src/components/AudioPlayer.tsx`
- `packages/web/src/components/DemoBanner.tsx`
- `packages/web/src/components/AddSongSection.tsx`

## Verification

- `pnpm --filter @music-player/web typecheck`: ✅ Pass (0 errors)
- `pnpm lint`: ✅ Pass (0 errors, 214 files checked)
- `pnpm test:web`: ✅ Pass (93 tests across 15 test files)

## Known Issues / Follow-up

- The `pnpm -r typecheck` command fails on `@music-player/shared` due to missing vitest type declarations — this is a pre-existing issue unrelated to these changes.
