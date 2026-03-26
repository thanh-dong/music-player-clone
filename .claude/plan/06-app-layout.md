# App Layout Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** Implement the shared app layout shell (sidebar navigation + main content area) matching the full-design.pen, and refactor existing pages to use it.

**Architecture:** Create a TanStack Router layout route (`_app.tsx`) that wraps all authenticated pages with a persistent sidebar + main content frame. The sidebar is a shared React component with nav items driven by a config array. The login page and auth routes remain outside this layout. Existing pages (`/`, `/add`) are moved under the layout route and stripped of their own outer wrappers.

**Tech Stack:** TanStack Router layout routes, React 19, Tailwind v4, lucide-react icons

---

## Design Spec Reference (from `designs/full-design.pen`)

### Design Variables
| Token | Value | Tailwind Class |
|-------|-------|---------------|
| page-bg | #121212 | `bg-page-bg` |
| surface | #1E1E1E | `bg-surface` |
| surface-elevated | #282828 | `bg-surface-elevated` |
| green-accent | #1DB954 | `text-green-accent` / `bg-green-accent` |
| orange-accent | #FF6B35 | `text-orange-accent` |
| text-primary | #FFFFFF | `text-text-primary` |
| text-secondary | #B3B3B3 | `text-text-secondary` |
| text-muted | #6A6A6A | `text-text-muted` |
| border | #333333 | N/A (add to theme) |
| yellow-accent | #F5A623 | N/A (add to theme) |
| surface-hover | #333333 | N/A (add to theme) |

### Layout Structure (1440x900 design)
```
┌─────────────────────────────────────────────┐
│ Screen (fill, bg-page-bg)                   │
│ ┌─────────┬───────────────────────────────┐ │
│ │ Sidebar │ Main Content                  │ │
│ │ 240px   │ flex-1                        │ │
│ │ surface │ padding: [32,40] = py-8 px-10 │ │
│ │ p-[24,16] │ gap: 28 = gap-7            │ │
│ │ = py-6 px-4 │                           │ │
│ │         │                               │ │
│ │ Logo    │ <Outlet />                    │ │
│ │ NavGroup│                               │ │
│ │         │                               │ │
│ └─────────┴───────────────────────────────┘ │
└─────────────────────────────────────────────┘
```

### Sidebar Component (Component/Sidebar: `XNF93`)
- **Width:** 240px, **Height:** fill, **BG:** `$surface`
- **Padding:** [24,16] → `py-6 px-4`
- **Layout:** vertical
- **Logo Area:** flex row, gap-10px → `gap-2.5`, padding-bottom 24 → `pb-6`
  - Radio icon (lucide): 24x24, fill `$green-accent`
  - "SilentiumFM" text: Plus Jakarta Sans, 20px, bold, `$text-primary`
- **Nav Group:** vertical, gap-2px → `gap-0.5`, width fill

### NavItem Component (Component/NavItem: `BeDgj`)
- **Layout:** horizontal, align-center, gap-12 → `gap-3`
- **Padding:** [10,16] → `py-2.5 px-4`
- **Corner radius:** 8 → `rounded-lg`
- **Width:** fill_container
- **Default state:** no fill, icon 20x20 `$text-secondary`, label Inter 14px 500 `$text-secondary`
- **Active state:** fill `$surface-elevated`, icon `$green-accent`, label `$text-primary`

### Navigation Items (from sidebar component)
| # | Icon (lucide) | Label | Route |
|---|--------------|-------|-------|
| 1 | layout-dashboard | Dashboard | `/` |
| 2 | list-music | Playlist | `/playlist` |
| 3 | circle-plus | Add Song | `/add` |
| 4 | thumbs-up | Voting | `/voting` |
| 5 | trophy | Leaderboard | `/leaderboard` |
| 6 | ban | Blacklist | `/admin/blacklist` |
| 7 | puzzle | Extension | `/admin/extension` |

---

## Task 1: Add Missing Tailwind Theme Tokens

**Files:**
- Modify: `packages/web/src/styles/app.css:3-14`

**Step 1: Update the Tailwind theme**

Add the missing design tokens from `full-design.pen` that aren't yet in the CSS theme.

```css
@import "tailwindcss";

@theme {
  --color-page-bg: #121212;
  --color-surface: #1e1e1e;
  --color-surface-elevated: #282828;
  --color-surface-hover: #333333;
  --color-border: #333333;
  --color-green-accent: #1db954;
  --color-green-hover: #1ed760;
  --color-orange-accent: #ff6b35;
  --color-red-accent: #e74c3c;
  --color-yellow-accent: #f5a623;
  --color-text-primary: #ffffff;
  --color-text-secondary: #b3b3b3;
  --color-text-muted: #6a6a6a;
  --font-jakarta: "Plus Jakarta Sans", sans-serif;
}
```

**Step 2: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 3: Commit**

```bash
git add packages/web/src/styles/app.css
git commit -m "feat(web): add missing design tokens to Tailwind theme"
```

---

## Task 2: Create the Sidebar Component

**Files:**
- Create: `packages/web/src/components/Sidebar.tsx`

**Step 1: Create the Sidebar component**

This component renders the sidebar with logo and navigation items. It uses `useRouterState` to detect the active route.

```typescript
import { Link, useRouterState } from "@tanstack/react-router";
import {
  Ban,
  CirclePlus,
  LayoutDashboard,
  ListMusic,
  Puzzle,
  Radio,
  ThumbsUp,
  Trophy,
} from "lucide-react";
import type { ComponentType, ReactNode } from "react";

interface NavItemConfig {
  icon: ComponentType<{ size: number; className?: string }>;
  label: string;
  to: string;
}

const NAV_ITEMS: NavItemConfig[] = [
  { icon: LayoutDashboard, label: "Dashboard", to: "/" },
  { icon: ListMusic, label: "Playlist", to: "/playlist" },
  { icon: CirclePlus, label: "Add Song", to: "/add" },
  { icon: ThumbsUp, label: "Voting", to: "/voting" },
  { icon: Trophy, label: "Leaderboard", to: "/leaderboard" },
  { icon: Ban, label: "Blacklist", to: "/admin/blacklist" },
  { icon: Puzzle, label: "Extension", to: "/admin/extension" },
];

const navItemBase =
  "flex w-full items-center gap-3 rounded-lg px-4 py-2.5 transition-colors";

const navItemVariants: Record<"active" | "inactive", string> = {
  active: "bg-surface-elevated",
  inactive: "hover:bg-surface-hover",
};

const navIconVariants: Record<"active" | "inactive", string> = {
  active: "text-green-accent",
  inactive: "text-text-secondary",
};

const navLabelVariants: Record<"active" | "inactive", string> = {
  active: "text-text-primary",
  inactive: "text-text-secondary",
};

export function Sidebar(): ReactNode {
  const routerState = useRouterState();
  const currentPath = routerState.location.pathname;

  return (
    <aside className="flex h-full w-60 shrink-0 flex-col bg-surface px-4 py-6">
      <div className="flex items-center gap-2.5 pb-6">
        <Radio size={24} className="text-green-accent" />
        <span className="font-jakarta text-xl font-bold text-text-primary">
          SilentiumFM
        </span>
      </div>
      <nav className="flex flex-col gap-0.5">
        {NAV_ITEMS.map((item) => {
          const isActive =
            item.to === "/"
              ? currentPath === "/"
              : currentPath.startsWith(item.to);
          const variant = isActive ? "active" : "inactive";
          const Icon = item.icon;

          return (
            <Link
              key={item.to}
              to={item.to}
              className={`${navItemBase} ${navItemVariants[variant]}`}
            >
              <Icon size={20} className={navIconVariants[variant]} />
              <span
                className={`text-sm font-medium ${navLabelVariants[variant]}`}
              >
                {item.label}
              </span>
            </Link>
          );
        })}
      </nav>
    </aside>
  );
}
```

**Step 2: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 3: Commit**

```bash
git add packages/web/src/components/Sidebar.tsx
git commit -m "feat(web): create Sidebar component matching design spec"
```

---

## Task 3: Create the App Layout Route

**Files:**
- Create: `packages/web/src/routes/_app.tsx`

TanStack Router uses pathless layout routes (prefixed with `_`) to wrap child routes with shared UI. The `_app` layout wraps all authenticated pages with sidebar + main content area.

**Step 1: Create the layout route**

```typescript
import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { Sidebar } from "../components/Sidebar.js";

export const Route = createFileRoute("/_app")({
  beforeLoad: ({ context }) => {
    if (!context.user) {
      throw redirect({ to: "/login" });
    }
  },
  component: AppLayout,
});

function AppLayout(): ReactNode {
  return (
    <div className="flex h-screen w-full bg-page-bg">
      <Sidebar />
      <main className="flex flex-1 flex-col gap-7 overflow-y-auto px-10 py-8">
        <Outlet />
      </main>
    </div>
  );
}
```

**Step 2: Run dev server to trigger route tree generation**

Run: `pnpm --filter @music-player/web dev` (start briefly, then stop — this regenerates `routeTree.gen.ts`)

Alternatively: Check if TanStack Router has a generate command. The route tree auto-generates on file creation.

**Step 3: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 4: Commit**

```bash
git add packages/web/src/routes/_app.tsx
git commit -m "feat(web): create _app layout route with sidebar + main area"
```

---

## Task 4: Move Index Route Under Layout

**Files:**
- Move: `packages/web/src/routes/index.tsx` → `packages/web/src/routes/_app/index.tsx`
- Modify: content of the index route

The home page (`/`) currently renders its own full-page wrapper. Move it under `_app/` so it inherits the sidebar layout. Strip the outer wrapper since the layout route handles it.

**Step 1: Create the directory and move the file**

```bash
mkdir -p packages/web/src/routes/_app
mv packages/web/src/routes/index.tsx packages/web/src/routes/_app/index.tsx
```

**Step 2: Update the index route component**

Remove the full-page wrapper (`min-h-screen`, `bg-gray-100`, etc.) and the auth redirect (the layout handles it). The component should only render the page-specific content.

```typescript
import { createFileRoute, useRouter } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { logoutUser } from "../../lib/auth.js";

export const Route = createFileRoute("/_app/")({
  component: DashboardPage,
});

function DashboardPage(): ReactNode {
  const { user } = Route.useRouteContext();
  const router = useRouter();

  if (!user) return null;

  async function handleSignOut(): Promise<void> {
    await logoutUser();
    await router.invalidate();
    await router.navigate({ to: "/login" });
  }

  return (
    <>
      <div className="flex items-center justify-between">
        <div className="flex flex-col gap-1">
          <h1 className="font-jakarta text-[28px] font-bold text-text-primary">
            Good afternoon!
          </h1>
          <p className="text-sm text-text-secondary">
            Here's what's playing at the office today
          </p>
        </div>
      </div>
      {/* Placeholder content — dashboard will be implemented later */}
      <div className="flex flex-col items-center justify-center gap-4 rounded-xl bg-surface p-12">
        {user.avatar_url && (
          <img
            src={user.avatar_url}
            alt={user.display_name}
            className="h-16 w-16 rounded-full"
          />
        )}
        <p className="text-lg font-semibold text-text-primary">
          Welcome, {user.display_name}
        </p>
        {user.is_admin && (
          <span className="rounded-full bg-surface-elevated px-3 py-1 text-xs font-medium text-yellow-accent">
            Admin
          </span>
        )}
        <button
          type="button"
          onClick={handleSignOut}
          className="mt-2 text-sm text-text-muted underline hover:text-text-secondary"
        >
          Sign out
        </button>
      </div>
    </>
  );
}
```

**Step 3: Trigger route tree regeneration**

Run dev server briefly or let the file watcher pick up the change.

**Step 4: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 5: Commit**

```bash
git add packages/web/src/routes/_app/index.tsx
git add -A  # catch deleted old route + regenerated routeTree
git commit -m "feat(web): move index route under _app layout, add dashboard placeholder"
```

---

## Task 5: Move Add Song Route Under Layout

**Files:**
- Move: `packages/web/src/routes/add.tsx` → `packages/web/src/routes/_app/add.tsx`
- Modify: route ID and strip outer wrapper

**Step 1: Move the file**

```bash
mv packages/web/src/routes/add.tsx packages/web/src/routes/_app/add.tsx
```

**Step 2: Update the route definition**

Change `createFileRoute("/add")` to `createFileRoute("/_app/add")`. Remove the auth redirect (layout handles it). Remove the outermost `<div className="flex h-full w-full flex-1 gap-7 p-8 px-10">` wrapper since the layout route's `<main>` already provides padding and gap.

The component content stays the same but the outermost wrapper changes to a fragment or a simpler container:

```typescript
// At the top of the file, change the route definition:
export const Route = createFileRoute("/_app/add")({
  // Remove the beforeLoad auth check — layout handles it
  loader: async () => {
    const [todayCount, recentAdditions] = await Promise.all([
      getTodayCount(),
      getRecentAdditions(),
    ]);
    return { todayCount, recentAdditions };
  },
  component: AddSongPage,
});

// In the AddSongPage component, change the outer wrapper from:
//   <div className="flex h-full w-full flex-1 gap-7 p-8 px-10">
// to:
//   <div className="flex h-full w-full flex-1 gap-7">
// (remove padding since layout provides it)
```

Also update the relative import path for `../../lib/auth.js` → `../../lib/songs.js` etc. (path depth stays the same since both old and new are one level from `src`).

**Step 3: Trigger route tree regeneration**

**Step 4: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 5: Commit**

```bash
git add packages/web/src/routes/_app/add.tsx
git add -A
git commit -m "feat(web): move add route under _app layout"
```

---

## Task 6: Move Admin Route Under Layout

**Files:**
- Move: `packages/web/src/routes/admin/index.tsx` → `packages/web/src/routes/_app/admin/index.tsx`
- Modify: route ID

**Step 1: Move the file**

```bash
mkdir -p packages/web/src/routes/_app/admin
mv packages/web/src/routes/admin/index.tsx packages/web/src/routes/_app/admin/index.tsx
```

**Step 2: Update the route definition**

Change `createFileRoute("/admin/")` to `createFileRoute("/_app/admin/")`.

**Step 3: Trigger route tree regeneration**

**Step 4: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 5: Clean up old empty admin directory**

```bash
rmdir packages/web/src/routes/admin 2>/dev/null || true
```

**Step 6: Commit**

```bash
git add packages/web/src/routes/_app/admin/index.tsx
git add -A
git commit -m "feat(web): move admin route under _app layout"
```

---

## Task 7: Create Placeholder Routes for Remaining Nav Items

**Files:**
- Create: `packages/web/src/routes/_app/playlist.tsx`
- Create: `packages/web/src/routes/_app/voting.tsx`
- Create: `packages/web/src/routes/_app/leaderboard.tsx`
- Create: `packages/web/src/routes/_app/admin/blacklist.tsx`
- Create: `packages/web/src/routes/_app/admin/extension.tsx`

Create stub pages for all navigation items that don't have routes yet. Each follows the same pattern — a header matching the design and a "coming soon" placeholder body.

**Step 1: Create playlist route**

```typescript
// packages/web/src/routes/_app/playlist.tsx
import { createFileRoute } from "@tanstack/react-router";
import type { ReactNode } from "react";

export const Route = createFileRoute("/_app/playlist")({
  component: PlaylistPage,
});

function PlaylistPage(): ReactNode {
  return (
    <>
      <div className="flex items-center justify-between">
        <div className="flex flex-col gap-1">
          <h1 className="font-jakarta text-[28px] font-bold text-text-primary">
            Today's Playlist
          </h1>
          <p className="text-[13px] text-text-secondary">
            Songs are played in order of votes. Playlist resets daily at
            midnight.
          </p>
        </div>
      </div>
      <div className="flex flex-1 items-center justify-center rounded-xl bg-surface">
        <p className="text-text-muted">Playlist view coming soon</p>
      </div>
    </>
  );
}
```

**Step 2: Create voting route**

```typescript
// packages/web/src/routes/_app/voting.tsx
import { createFileRoute } from "@tanstack/react-router";
import type { ReactNode } from "react";

export const Route = createFileRoute("/_app/voting")({
  component: VotingPage,
});

function VotingPage(): ReactNode {
  return (
    <>
      <div className="flex items-center justify-between">
        <div className="flex flex-col gap-1">
          <h1 className="font-jakarta text-[28px] font-bold text-text-primary">
            Vote for Songs
          </h1>
          <p className="text-[13px] text-text-secondary">
            Upvote your favorites to move them up the queue
          </p>
        </div>
      </div>
      <div className="flex flex-1 items-center justify-center rounded-xl bg-surface">
        <p className="text-text-muted">Voting view coming soon</p>
      </div>
    </>
  );
}
```

**Step 3: Create leaderboard route**

```typescript
// packages/web/src/routes/_app/leaderboard.tsx
import { createFileRoute } from "@tanstack/react-router";
import type { ReactNode } from "react";

export const Route = createFileRoute("/_app/leaderboard")({
  component: LeaderboardPage,
});

function LeaderboardPage(): ReactNode {
  return (
    <>
      <div className="flex items-center justify-between">
        <div className="flex flex-col gap-1">
          <h1 className="font-jakarta text-[28px] font-bold text-text-primary">
            Leaderboard
          </h1>
          <p className="text-[13px] text-text-secondary">
            Top voters and music champions this week
          </p>
        </div>
      </div>
      <div className="flex flex-1 items-center justify-center rounded-xl bg-surface">
        <p className="text-text-muted">Leaderboard coming soon</p>
      </div>
    </>
  );
}
```

**Step 4: Create blacklist route**

```typescript
// packages/web/src/routes/_app/admin/blacklist.tsx
import { createFileRoute } from "@tanstack/react-router";
import type { ReactNode } from "react";

export const Route = createFileRoute("/_app/admin/blacklist")({
  component: BlacklistPage,
});

function BlacklistPage(): ReactNode {
  return (
    <>
      <div className="flex items-center justify-between">
        <div className="flex flex-col gap-1">
          <h1 className="font-jakarta text-[28px] font-bold text-text-primary">
            Blacklist & Genre Control
          </h1>
          <p className="text-[13px] text-text-secondary">
            Manage blocked songs and restricted genres
          </p>
        </div>
      </div>
      <div className="flex flex-1 items-center justify-center rounded-xl bg-surface">
        <p className="text-text-muted">Blacklist management coming soon</p>
      </div>
    </>
  );
}
```

**Step 5: Create extension route**

```typescript
// packages/web/src/routes/_app/admin/extension.tsx
import { createFileRoute } from "@tanstack/react-router";
import type { ReactNode } from "react";

export const Route = createFileRoute("/_app/admin/extension")({
  component: ExtensionPage,
});

function ExtensionPage(): ReactNode {
  return (
    <>
      <div className="flex items-center justify-between">
        <div className="flex flex-col gap-1">
          <h1 className="font-jakarta text-[28px] font-bold text-text-primary">
            Browser Extension
          </h1>
          <p className="text-[13px] text-text-secondary">
            Install the extension on the music machine's browser to play songs
            from the queue
          </p>
        </div>
      </div>
      <div className="flex flex-1 items-center justify-center rounded-xl bg-surface">
        <p className="text-text-muted">Extension setup coming soon</p>
      </div>
    </>
  );
}
```

**Step 6: Trigger route tree regeneration**

**Step 7: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 8: Commit**

```bash
git add packages/web/src/routes/_app/playlist.tsx packages/web/src/routes/_app/voting.tsx packages/web/src/routes/_app/leaderboard.tsx packages/web/src/routes/_app/admin/blacklist.tsx packages/web/src/routes/_app/admin/extension.tsx
git add -A
git commit -m "feat(web): add placeholder routes for all sidebar nav items"
```

---

## Task 8: Update Login Page to Match Final Design

**Files:**
- Modify: `packages/web/src/routes/login.tsx`

The login page already closely matches the design but needs minor tweaks. Compare with the design screenshot (`nhhH1`):

- The gradient overlay colors should match: `#12121200` → `#121212AA` → `#121212EE`
- Footer row with "Don't have an account? Sign up" link is missing

**Step 1: Update the login page**

Add the footer row below the Slack button:

```typescript
// In RightPanel, after <SlackButton>, add:
<div className="flex items-center justify-center gap-1">
  <span className="font-jakarta text-[13px] text-text-muted">
    Don't have an account?
  </span>
  <span className="font-jakarta text-[13px] font-semibold text-green-accent">
    Sign up
  </span>
</div>
```

Update the gradient overlay to match design exactly:
```
linear-gradient(to bottom, #12121200 0%, #121212AA 65%, #121212EE 100%)
```

**Step 2: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 3: Commit**

```bash
git add packages/web/src/routes/login.tsx
git commit -m "feat(web): update login page to match final design spec"
```

---

## Task 9: Visual Verification

**Step 1: Start the dev server**

Run: `pnpm dev`

**Step 2: Manual verification checklist**

- [ ] `/login` — shows split-panel login with gradient, logo, Slack button, footer row
- [ ] `/` — shows sidebar (Dashboard active) + dashboard placeholder content
- [ ] `/add` — shows sidebar (Add Song active) + full add-song page content
- [ ] `/playlist` — shows sidebar (Playlist active) + coming soon placeholder
- [ ] `/voting` — shows sidebar (Voting active) + coming soon placeholder
- [ ] `/leaderboard` — shows sidebar (Leaderboard active) + coming soon placeholder
- [ ] `/admin/blacklist` — shows sidebar (Blacklist active) + coming soon placeholder
- [ ] `/admin/extension` — shows sidebar (Extension active) + coming soon placeholder
- [ ] Sidebar nav links navigate correctly between all pages
- [ ] Active nav item is highlighted with `bg-surface-elevated`, green icon, white text
- [ ] Non-active nav items have `text-secondary` styling
- [ ] Logo shows Radio icon + "SilentiumFM" text
- [ ] Auth redirect: unauthenticated users redirected to `/login`
- [ ] Auth redirect: authenticated users on `/login` redirected to `/`

**Step 3: Final lint and typecheck**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 4: Commit any final fixes**

---

## Summary

| Task | Description | Files Changed |
|------|-------------|---------------|
| 1 | Add missing Tailwind theme tokens | `app.css` |
| 2 | Create Sidebar component | `components/Sidebar.tsx` (new) |
| 3 | Create `_app` layout route | `routes/_app.tsx` (new) |
| 4 | Move index route under layout | `routes/_app/index.tsx` (moved + refactored) |
| 5 | Move add route under layout | `routes/_app/add.tsx` (moved + refactored) |
| 6 | Move admin route under layout | `routes/_app/admin/index.tsx` (moved) |
| 7 | Create placeholder routes | 5 new route files |
| 8 | Update login page | `routes/login.tsx` |
| 9 | Visual verification | No code changes |
