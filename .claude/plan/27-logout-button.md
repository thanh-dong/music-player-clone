# Logout Button Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** Add a "Logout" button pinned to the bottom of the Sidebar that calls `logoutUser()` and redirects to `/login`.

**Architecture:** Single file change — `Sidebar.tsx` only. The `logoutUser()` server function and the `/internal/auth/logout` server route already exist. The button is added via a `mt-auto` wrapper at the bottom of the sidebar flex column, styled to match existing nav items.

**Tech Stack:** React 19, TanStack Router (`useRouter`), lucide-react, Tailwind v4.

---

### Task 1: Add logout button to Sidebar

**Files:**
- Modify: `packages/web/src/components/Sidebar.tsx`

No server changes. No new files.

---

**Step 1: Verify current Sidebar renders without errors**

Run the dev server and confirm the sidebar is visible before making changes (manual check, or just proceed if confident).

---

**Step 2: Update `Sidebar.tsx`**

Full replacement of the file. Key changes:
- Add `LogOut` to lucide-react imports
- Add `useRouter` to tanstack-router imports
- Import `logoutUser` from `../lib/auth.js`
- Wrap `<nav>` and a new logout `<button>` inside a flex column that fills height; push logout to bottom with `mt-auto`
- Logout handler: calls `logoutUser()` in try/finally, always navigates to `/login`

```typescript
import { Link, useRouteContext, useRouter, useRouterState } from "@tanstack/react-router";
import {
  Ban,
  CirclePlus,
  Flag,
  History,
  LayoutDashboard,
  ListMusic,
  LogOut,
  Puzzle,
  Radio,
  ThumbsUp,
  Trophy,
  Users,
} from "lucide-react";
import type { ComponentType, ReactNode } from "react";
import { logoutUser } from "../lib/auth.js";

interface NavItemConfig {
  icon: ComponentType<{ size: number; className?: string }>;
  label: string;
  to: string;
  adminOnly?: boolean;
}

const NAV_ITEMS: NavItemConfig[] = [
  { icon: LayoutDashboard, label: "Dashboard", to: "/" },
  { icon: ListMusic, label: "Playlist", to: "/playlist" },
  { icon: CirclePlus, label: "Add Song", to: "/add" },
  { icon: ThumbsUp, label: "Voting", to: "/voting" },
  { icon: Trophy, label: "Leaderboard", to: "/leaderboard" },
  { icon: History, label: "History", to: "/history" },
  { icon: Users, label: "Users", to: "/admin/users", adminOnly: true },
  { icon: Ban, label: "Blacklist", to: "/admin/blacklist", adminOnly: true },
  { icon: Flag, label: "Flagged", to: "/admin/flagged", adminOnly: true },
  { icon: Puzzle, label: "Extension", to: "/admin/extension", adminOnly: true },
];

const navItemBase = "flex w-full items-center gap-3 rounded-lg px-4 py-2.5 transition-colors";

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
  const { user } = useRouteContext({ from: "/_app" });
  const router = useRouter();
  const isAdmin = user?.is_admin ?? false;

  const visibleItems = NAV_ITEMS.filter((item) => !item.adminOnly || isAdmin);

  async function handleLogout(): Promise<void> {
    try {
      await logoutUser();
    } finally {
      await router.navigate({ to: "/login" });
    }
  }

  return (
    <aside className="flex h-full w-60 shrink-0 flex-col bg-surface px-4 py-6">
      <div className="flex items-center gap-2.5 pb-6">
        <Radio size={24} className="text-green-accent" />
        <span className="font-jakarta text-xl font-bold text-text-primary">SilentiumFM</span>
      </div>
      <nav className="flex flex-col gap-0.5">
        {visibleItems.map((item) => {
          const isActive = item.to === "/" ? currentPath === "/" : currentPath.startsWith(item.to);
          const variant = isActive ? "active" : "inactive";
          const Icon = item.icon;

          return (
            <Link
              key={item.to}
              to={item.to}
              className={`${navItemBase} ${navItemVariants[variant]}`}
            >
              <Icon size={20} className={navIconVariants[variant]} />
              <span className={`text-sm font-medium ${navLabelVariants[variant]}`}>
                {item.label}
              </span>
            </Link>
          );
        })}
      </nav>
      <div className="mt-auto">
        <button
          type="button"
          onClick={handleLogout}
          className={`${navItemBase} ${navItemVariants.inactive}`}
        >
          <LogOut size={20} className={navIconVariants.inactive} />
          <span className={`text-sm font-medium ${navLabelVariants.inactive}`}>Logout</span>
        </button>
      </div>
    </aside>
  );
}
```

---

**Step 3: Type-check and lint**

```bash
pnpm -r typecheck && pnpm lint
```

Expected: no errors.

If lint complains about unused imports or formatting, run:

```bash
pnpm lint:fix
```

---

**Step 4: Validate checklist**

- [x] Exported function has explicit return type (`ReactNode`)
- [x] Type-only imports use `import type`
- [x] Relative import uses `.js` extension (`../lib/auth.js`)
- [x] No `any`
- [x] Props defined as interface, destructured in signature (no new props here)
- [x] Tailwind variants stored in Record objects (reuses existing records)
- [x] `handleLogout` navigates to `/login` in `finally` block — error-safe

---

**Step 5: Commit**

```bash
git add packages/web/src/components/Sidebar.tsx
git commit -m "feat(web): add logout button to sidebar"
```
