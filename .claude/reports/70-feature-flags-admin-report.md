# Feature Flags Admin Panel — Implementation Report

**Feature:** Feature Flags Admin Panel (Task 70)
**Plan:** `.claude/plan/70-feature-flags-admin.md`
**Status:** Complete — all tests pass, zero type errors, zero lint errors

---

## Summary

Implemented a runtime feature flag system with a `feature_flags` SQLite table, admin CRUD routes, and an `/admin/features` page. Admins can toggle user-facing features on/off; toggling `lucky_skip` off immediately hides the Lucky Skip button for all users without requiring a deploy.

---

## Files Changed

| Action | File |
|--------|------|
| Modified | `packages/server/src/lib/db-schema.ts` |
| Created | `packages/server/src/lib/feature-flags.ts` |
| Created | `packages/server/src/lib/feature-flags.test.ts` |
| Created | `packages/server/src/routes/internal/admin-feature-flags.ts` |
| Created | `packages/server/src/routes/internal/admin-feature-flags.test.ts` |
| Modified | `packages/server/src/routes/internal/index.ts` |
| Modified | `packages/server/src/routes/internal/skips.ts` |
| Modified | `packages/shared/src/types.ts` |
| Created | `packages/web/src/lib/feature-flags.ts` |
| Created | `packages/web/src/routes/_app/admin/features.tsx` |
| Modified | `packages/web/src/components/AdminNav.tsx` |
| Modified | `packages/web/src/components/AdminNav.test.tsx` |
| Modified | `packages/web/src/components/NowPlayingBar.tsx` |
| Modified | `packages/web/src/components/NowPlayingBar.test.tsx` |
| Modified | `packages/web/src/routes/_app.tsx` |
| Modified | `packages/web/src/lib/skips.ts` |
| Modified (fix) | `packages/web/src/hooks/useListeners.test.tsx` |
| Modified (fix) | `packages/web/src/routes/_app/admin/settings.tsx` |

---

## Task-by-Task Results

### Task 1 — DB Migration V17

`SCHEMA_V17` constant and migration block added to `db-schema.ts`. Creates `feature_flags` table with `key`, `enabled`, `label`, `description` columns; seeds `lucky_skip` row on first run.

### Task 2 — Shared types

Added to `packages/shared/src/types.ts`:
- `FeatureFlag` interface
- `FeatureFlagKey = "lucky_skip"` type
- `feature_enabled: boolean` field on `SkipStatus`

### Task 3 — `isFeatureEnabled()` helper

`packages/server/src/lib/feature-flags.ts` — single exported function. Defaults to `true` for unknown keys (safe default = on). 3 tests: seeded enabled, unknown key, disabled flag.

### Task 4 — Admin feature flags routes

`packages/server/src/routes/internal/admin-feature-flags.ts` — Hono sub-app with:
- `POST /list` — returns all flags, booleans coerced from SQLite integers
- `POST /toggle` — validates key exists, updates `enabled`, returns updated flag

Mounted at `/admin/feature-flags` in `index.ts` (after the existing admin route block). 4 tests: list returns flags, toggle on/off, 404 for unknown key, 401 without auth.

> **Deviation from plan:** Test expected status 403 for unauthenticated request, but `authMiddleware` returns 401 (Unauthorized) for invalid sessions — 403 (Forbidden) is only returned by `adminMiddleware` for non-admin authenticated users. Test corrected to expect 401.

### Task 5 — Inject `feature_enabled` into skip status

`skips.ts` `/status` handler now calls `isFeatureEnabled("lucky_skip")` once and includes `feature_enabled` in both the "used" and "not used" response branches.

### Task 6 — Web server functions

`packages/web/src/lib/feature-flags.ts` — two server functions:
- `fetchFeatureFlags()` — no input, returns `FeatureFlag[]`
- `toggleFeatureFlag({ key, enabled })` — validated with Zod schema

### Task 7 — `/admin/features` page

`packages/web/src/routes/_app/admin/features.tsx` — full TanStack Router file route with:
- `beforeLoad` admin guard
- `useQuery` with `staleTime: 0`
- `useMutation` with `invalidateQueries` on success
- `FeatureFlagCard` component with accessible toggle switch (`role="switch"`, `aria-checked`, `aria-label`)
- Toggle uses `bg-green-accent` / `bg-border` to match existing voice-bot toggle style

### Task 8 — AdminNav Features tab

Added `ToggleLeft` icon import and Features link between Settings and Voice Bot tabs. Updated test to assert 6 links and 6 SVGs.

### Task 9 — LuckySkipButton feature guard

`NowPlayingBar` props: added `skipFeatureEnabled: boolean`. Render condition changed from `{song && (` to `{song && skipFeatureEnabled && (`. `_app.tsx` passes `skipStatus?.feature_enabled ?? true` (defaults to `true` — safe, shows button when status unavailable). Test updated with `skipFeatureEnabled: true`.

---

## Pre-existing Issues Fixed

Two pre-existing type issues surfaced when the build regenerated `routeTree.gen.ts` to include the new `/admin/features` route:

1. **`useListeners.test.tsx`** — `UseListenersOptions` had gained a required `nowPlaying: boolean` prop in a prior commit, but the test was never updated. Added `nowPlaying` to `HookProps` type and all `renderHook`/`rerender` call sites.

2. **`settings.tsx`** — `useNavigate({ from })` and `useSearch({ from })` used `"/_app/admin/settings"` (route ID), but TanStack Router v1.163 uses different `from` constraints for each hook:
   - `useNavigate` uses `RoutePaths` (full path) → changed to `"/admin/settings"`
   - `useSearch` uses `RouteIds` (internal ID) → kept as `"/_app/admin/settings"`

---

## Test Results

```
packages/server: 64 passed, 0 failed
packages/web:   139 passed, 0 failed (21 test files)
packages/shared:  77 passed, 0 failed
```

## Quality Gates

```
pnpm -r typecheck   → 0 errors
pnpm lint           → 0 errors, 0 warnings
pnpm test           → 280 passed, 0 failed
```
