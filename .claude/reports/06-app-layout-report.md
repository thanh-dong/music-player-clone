# App Layout Implementation Report

**Plan:** `.claude/plan/06-app-layout.md`
**Date:** 2026-02-26

---

## Tasks Completed

### Task 1: Add Missing Tailwind Theme Tokens
- **Status:** Completed
- **File modified:** `packages/web/src/styles/app.css`
- Added tokens: `--color-surface-hover`, `--color-border`, `--color-green-hover`, `--color-yellow-accent`
- All existing tokens preserved

### Task 2: Create Sidebar Component
- **Status:** Completed
- **File created:** `packages/web/src/components/Sidebar.tsx`
- Implements all 7 nav items with lucide icons
- Active state detection using `useRouterState`
- Tailwind variant Records for active/inactive states per code standards
- Logo with Radio icon + "SilentiumFM" branding

### Task 3: Create _app Layout Route
- **Status:** Completed
- **File created:** `packages/web/src/routes/_app.tsx`
- Pathless layout route wrapping all authenticated pages
- Auth redirect to `/login` in `beforeLoad`
- Sidebar + main content area with `overflow-y-auto`

### Task 4: Move Index Route Under Layout
- **Status:** Completed
- **File moved:** `routes/index.tsx` → `routes/_app/index.tsx`
- Stripped full-page wrapper (layout provides it)
- Removed auth redirect (layout handles it)
- Updated route ID to `/_app/`
- Added dashboard-style header with greeting

### Task 5: Move Add Song Route Under Layout
- **Status:** Completed
- **File moved:** `routes/add.tsx` → `routes/_app/add.tsx`
- Stripped outer padding wrapper (`p-8 px-10`) since layout `<main>` provides it
- Removed auth redirect (layout handles it)
- Updated route ID to `/_app/add`
- Updated import paths for new directory depth

### Task 6: Move Admin Route Under Layout
- **Status:** Completed
- **File moved:** `routes/admin/index.tsx` → `routes/_app/admin/index.tsx`
- Updated route ID to `/_app/admin/`
- Updated admin redirect to `/admin/blacklist`
- Updated import path for `lib/admin.js`
- Cleaned up empty old admin directory

### Task 7: Create Placeholder Routes
- **Status:** Completed
- **Files created:**
  - `routes/_app/playlist.tsx`
  - `routes/_app/voting.tsx` (replaced by linter hook with full voting implementation)
  - `routes/_app/leaderboard.tsx`
  - `routes/_app/admin/blacklist.tsx`
  - `routes/_app/admin/extension.tsx`
- Each has consistent header pattern and "coming soon" placeholder

### Task 8: Update Login Page
- **Status:** Completed
- **File modified:** `routes/login.tsx`
- Updated gradient overlay: `#121212DD 70%` → `#121212AA 65%`, `#121212FF` → `#121212EE`
- Added footer row: "Don't have an account? Sign up"

### Task 9: Verify Build
- **Status:** Completed
- Route tree auto-regenerated via TanStack Router plugin
- `pnpm -r typecheck` — all 3 packages pass
- `pnpm -r lint` — all 3 packages pass, 0 issues

---

## Deviations from Plan

1. **Voting page:** The placeholder voting route was automatically replaced by the linter/hook with a full voting page implementation that imports from `../../lib/voting.js`. This is correct and ahead of plan — the voting feature was already built.

2. **Admin route redirect:** Changed redirect target from `/admin/users` to `/admin/blacklist` since blacklist is the first admin nav item in the sidebar design.

---

## Files Created or Modified

| File | Action |
|------|--------|
| `packages/web/src/styles/app.css` | Modified (new tokens) |
| `packages/web/src/components/Sidebar.tsx` | Created |
| `packages/web/src/routes/_app.tsx` | Created |
| `packages/web/src/routes/_app/index.tsx` | Created (moved from routes/index.tsx) |
| `packages/web/src/routes/_app/add.tsx` | Created (moved from routes/add.tsx) |
| `packages/web/src/routes/_app/admin/index.tsx` | Created (moved from routes/admin/index.tsx) |
| `packages/web/src/routes/_app/playlist.tsx` | Created |
| `packages/web/src/routes/_app/voting.tsx` | Created (enhanced by hook) |
| `packages/web/src/routes/_app/leaderboard.tsx` | Created |
| `packages/web/src/routes/_app/admin/blacklist.tsx` | Created |
| `packages/web/src/routes/_app/admin/extension.tsx` | Created |
| `packages/web/src/routes/login.tsx` | Modified (gradient + footer) |
| `packages/web/src/routeTree.gen.ts` | Auto-regenerated |
| `packages/web/src/routes/index.tsx` | Deleted |
| `packages/web/src/routes/add.tsx` | Deleted |
| `packages/web/src/routes/admin/index.tsx` | Deleted |

---

## Known Issues / Follow-up

- Dashboard page (`/`) is a placeholder — needs full implementation per design
- Playlist, leaderboard, blacklist, and extension pages are stubs
- "Sign up" link on login page is non-functional (no href) — design shows it as static text
- Admin route guard could be added at `_app/admin` layout level instead of individual admin routes
