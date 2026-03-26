# Admin Settings Staged Editor Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** Redesign the admin Settings tab into a staged, profile-like editing flow without changing backend behavior or other admin tabs.

**Architecture:** Keep the route at `packages/web/src/routes/_app/admin/settings.tsx` and reuse existing TanStack Query data + mutations. Introduce a local section-selection state for overview vs focused editing, consolidate the General settings into one draft form, and keep the remaining section logic intact inside the new focused shell.

**Tech Stack:** React 19, TanStack Query, TanStack Router, Tailwind CSS v4, Vitest, Testing Library, lucide-react.

---

### Task 1: Add failing UI tests for the staged settings flow

**Files:**
- Create: `packages/web/src/routes/_app/admin/settings.test.tsx`
- Modify: `packages/web/src/components/AdminNav.test.tsx` (or create if missing)

**Step 1: Write the failing test**

- Add a route-level test that expects `SettingsPage` to render an overview card for `General`, open a focused editor when selected, and return to the overview when the back action is used.
- Add an admin nav test that expects both `Settings` and `Voice Bot` tabs to render icons.

**Step 2: Run test to verify it fails**

Run: `pnpm --filter @music-player/web test -- src/routes/_app/admin/settings.test.tsx src/components/AdminNav.test.tsx`

Expected: FAIL because the staged editor UI and extra Settings icon do not exist yet.

### Task 2: Implement the staged Settings hub and focused panel shell

**Files:**
- Modify: `packages/web/src/routes/_app/admin/settings.tsx`

**Step 1: Add local section state**

- Add a section-selection state such as `overview | general | schedule | cookies | binaries`.
- Render a polished overview with summary cards when in overview mode.
- Render a focused panel with back navigation when a section is active.

**Step 2: Consolidate General settings into one staged form**

- Replace the three separate inline forms with one local draft object seeded from `fetchSettings()`.
- Add consistent `Save` and `Cancel` actions.
- Preserve the existing `updateSettings()` contract.

**Step 3: Reframe existing section components**

- Keep `PlaybackScheduleSection`, `CookiesSection`, and `BinariesSection` behavior intact.
- Wrap them in the new focused editing shell with improved heading, spacing, and helper copy.

### Task 3: Polish admin tab presentation

**Files:**
- Modify: `packages/web/src/components/AdminNav.tsx`

**Step 1: Add Settings icon**

- Add a lightweight Lucide icon to the `Settings` tab label using the same inline icon treatment as `Voice Bot`.
- Preserve route behavior and active styling.

### Task 4: Verify and clean up

**Files:**
- Modify as needed based on test/lint output

**Step 1: Run targeted tests**

Run: `pnpm --filter @music-player/web test -- src/routes/_app/admin/settings.test.tsx src/components/AdminNav.test.tsx`

**Step 2: Run typecheck and lint**

Run: `pnpm --filter @music-player/web typecheck && pnpm --filter @music-player/web lint`

**Step 3: Refine copy and spacing only if tests stay green**

- Keep changes scoped to the Settings route and admin nav.
