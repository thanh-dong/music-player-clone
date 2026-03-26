## Project Issues Tracker

Last updated: 2026-03-10

---

## Quick Overview

| Severity | Count | Status |
|----------|-------|--------|
| Critical | 0 | ✅ All fixed (PR #37) |
| High | 1 | H4 deferred; rest ✅ Fixed |
| Medium | 20 | Next sprint |
| Low | 15 | Nice to have |
| **Total** | **42** | |

---

## Issues by Category

| Category | Critical | High | Medium | Low | Total |
|----------|----------|------|--------|-----|-------|
| UI/Visual | ~~4~~ 0 | 5 | 10 | 8 | 23 |
| User Flow | ~~2~~ 0 | 3 | 4 | 3 | 10 |
| API/Integration | ~~3~~ 0 | 2 | 3 | 2 | 7 |
| Performance | ~~1~~ 0 | 2 | 3 | 2 | 7 |

---

## Critical Issues (Fix Immediately)

> ✅ All 10 critical issues resolved in PR #37 (`fix/critical-issues`) — 2026-03-10

| # | Issue | File | Status |
|---|-------|------|--------|
| C1 | Missing error boundaries | `__root.tsx` | ✅ Fixed — `ErrorBoundary` class component wraps `<Outlet />` |
| C2 | Auth race condition | `__root.tsx` | ✅ Fixed — `RootPending` spinner added as `pendingComponent` |
| C3 | OAuth error handling gap | `auth/callback.tsx` | ✅ Fixed — redirects with `?error=auth_failed` / `?error=network_error`; login shows banner |
| C4 | Missing server function error handling | `lib/internal-api.ts` | ✅ Fixed — timeout detection, safe JSON parse, HTTP status on errors |
| C5 | Race condition in vote toggle | `PlaylistQueueSection.tsx` | ✅ Fixed — `isVotePending` prop disables button during mutation |
| C6 | Socket.IO missing error handlers | `lib/socket.ts` | ✅ Fixed — `connect_error`, `disconnect`, `reconnect_failed` handlers added |
| C7 | Hardcoded RGBA in login | `login.tsx` | ✅ Fixed — uses `var(--gradient-page-bg-overlay)` CSS custom property |
| C8 | Hardcoded colors in AudioPlayer | `AudioPlayer.tsx` | ✅ Fixed — replaced with design tokens (`bg-page-bg`, `bg-overlay`, `text-text-primary`, etc.) |
| C9 | Hardcoded colors in DemoBanner | `DemoBanner.tsx` | ✅ Fixed — replaced with `yellow-accent`, `orange-accent`, `page-bg`, `text-primary` |
| C10 | Missing ARIA attributes | `AddSongSection.tsx` | ✅ Fixed — `role="combobox"`, `aria-expanded`, `role="listbox"`, `role="option"` added |

---

## High Severity Issues (Fix Before Release)

| # | Issue | File | Description |
|---|-------|------|-------------|
| H1 | Large component without lazy loading | `PlaylistQueueSection.tsx` | ✅ Fixed (fix/issue-tracker-high) — `React.lazy` + `Suspense` in dashboard |
| H2 | Inline functions in JSX | Multiple files | ✅ Fixed (fix/issue-tracker-high) — `useCallback` wrappers in `_app.tsx`, `NowPlayingBar.tsx` |
| H3 | Improper query invalidation | `_app.tsx:193-237` | ✅ Fixed (fix/issue-tracker-high) — `onSettled` → `onSuccess` for all mutations |
| H4 | Missing request deduplication | `useAudioStream.ts:135-198` | Parallel HTTP streams possible |
| H5 | Missing route error boundaries | Multiple routes | ✅ Fixed (fix/issue-tracker-high) — `RouteErrorFallback` + `errorComponent` on all 12 routes |
| H6 | Silent mutation failures | `PlaylistQueueSection.tsx:78-106` | ✅ Fixed (fix/issue-tracker-high) — `MutationErrorBanner` with auto-dismiss |
| H7 | Missing useCallback | `NowPlayingBar.tsx:266` | ✅ Fixed (fix/issue-tracker-high) — `handleVote` callback extracted |
| H8 | Inconsistent typography scale | Multiple files | ✅ Fixed (PR fix/46-sprint-3-polish) — all `text-[Npx]` replaced with tokens |
| H9 | Hardcoded spacing values | Multiple components | ✅ Fixed (fix/issue-tracker-high) — spacing tokens + Tailwind scale (`w-15`, `w-22`) |
| H10 | Non-design system colors | Multiple files | ✅ Fixed (PR fix/46-sprint-3-polish) — all red/blue/amber/rose/sky replaced with tokens |
| H11 | Missing modal focus trap | `ModalOverlay.tsx` | ✅ Fixed (PR fix/46-sprint-3-polish) — `focus-trap-react` added |
| H12 | Missing hover/focus states | `admin/blacklist.tsx` | ✅ Fixed (PR fix/46-sprint-3-polish) — `focus-ring` added to all buttons |

---

## Files Requiring Most Attention

| Priority | File | Issues |
|----------|------|--------|
| 1 | `__root.tsx` | Missing error boundary, auth race condition, no loading state |
| 2 | `PlaylistQueueSection.tsx` | Race conditions, lazy loading needed, inline functions |
| 3 | `lib/socket.ts` | ~~Missing error handlers, no reconnection backoff~~ ✅ (PR #37 + fix/46-sprint-3-polish) |
| 4 | `hooks/useAudioStream.ts` | No request deduplication, missing timeout, error recovery gap |
| 5 | `login.tsx` | Inconsistent typography, arbitrary spacing |
| 6 | `AddSongSection.tsx` | Inline functions, validation feedback |
| 7 | `AudioPlayer.tsx` | Remaining layout/performance concerns |
| 8 | `AdminBroadcastControls.tsx` | Inconsistent disabled states |

---

## Previously Known Issues

| Issue | Status | Source |
|-------|--------|--------|
| Integration test coverage gaps | Deferred | `07-flagging-report.md` |
| Unused FlagCount route/type | Dead code | `07-flagging-report.md` |
| routeTree.gen.ts stale imports | Auto-fixes on dev start | `34-combined-dashboard-ui-report.md` |
| SkipStatus.skip_song_id unused | Intentional | `23-lucky-skip-ui-report.md` |
| FlagModal hardcoded colors | Technical debt | `23-lucky-skip-ui-report.md` |
| Incomplete flagging test coverage | TODO | `07-flagging.md` |

---

## Sprint Recommendations

### Sprint 1: Critical Stability ✅ Complete (PR #37, 2026-03-10)
- ~~Add global error boundary in `__root.tsx`~~
- ~~Fix auth race condition and OAuth error handling~~
- ~~Add server function error handling~~
- ~~Fix vote toggle race condition~~
- ~~Add Socket.IO error handlers~~

### Sprint 2: High Priority Fixes ✅ Mostly Complete (fix/issue-tracker-high, 2026-03-10)
- ~~Lazy load `PlaylistQueueSection`~~ (React.lazy + Suspense)
- ~~Add useCallback wrappers throughout~~ (_app.tsx, NowPlayingBar.tsx)
- ~~Fix query invalidation patterns~~ (onSettled → onSuccess)
- Add audio stream deduplication (H4 deferred)
- ~~Add route-level error boundaries~~ (RouteErrorFallback on all 12 routes)
- ~~Add mutation error UI~~ (MutationErrorBanner with auto-dismiss)
- ~~Replace hardcoded spacing~~ (spacing tokens + Tailwind scale)

### Sprint 3: UI/UX Polish ✅ Complete (PR fix/46-sprint-3-polish, 2026-03-10)
- ~~Add focus trap to modals~~ (`focus-trap-react` in ModalOverlay)
- Add client-side form validation
- ~~Add Socket.IO reconnection backoff~~ (1s→30s exponential backoff)
- ~~Standardize typography~~ (7 scale tokens, all `text-[Npx]` eliminated)
- ~~Fix hardcoded colors~~ (blue/amber/rose/sky/red all migrated to tokens)

### Sprint 4: Standards & Consistency
- Standardize disabled states and button heights
- Create z-index scale
- Add type guards
- Preserve navigation state

---

## Code Quality Status

From `2026-03-02-ui-optimization-report.md`:

| Check | Status |
|-------|--------|
| `pnpm -r typecheck` | PASS |
| `pnpm lint` (Biome) | PASS |
| Explicit return types | PASS |
| `import type` usage | PASS |
| `.js` extensions | PASS |
| No `any` types | PASS |
| Design token usage | PASS |

---

## Architecture Reminders

- Never expose `/internal/*` routes externally (localhost-only)
- Never edit `routeTree.gen.ts` (auto-generated)
- All writes must proxy through `forwardToServer()`
- Parameterized prepared statements for all SQL queries
