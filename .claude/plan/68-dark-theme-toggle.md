# Dark Theme Toggle Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** Add a toggleable dark/light theme to SilentiumFM — warm dark backgrounds with terracotta accents, persisted to localStorage, with OS preference fallback and a sun/moon toggle button in the header.

**Architecture:** CSS custom property swap via `[data-theme="dark"]` on `<html>`. All existing Tailwind utility classes (`bg-surface`, `text-text-primary`, etc.) automatically pick up dark values with zero component changes. A `useTheme` hook manages state, localStorage, and the HTML attribute. The toggle button lives in `PageWrapper.tsx`'s `SharedHeader`.

**Tech Stack:** Tailwind v4 CSS custom properties, React 19, lucide-react (`Sun`/`Moon` icons), localStorage API, `prefers-color-scheme` media query.

---

### Task 1: Add dark theme CSS tokens to `app.css`

**Files:**
- Modify: `packages/web/src/styles/app.css`

**Step 1: Add the `[data-theme="dark"]` block**

Open `packages/web/src/styles/app.css`. After the closing `}` of the `@theme { ... }` block (around line 69), add the following block. This redefines only the color tokens — typography, spacing, and shadows are unchanged.

```css
/* ── Dark theme overrides ─────────────────────────────────────────── */

[data-theme="dark"] {
  --color-page-bg: #0f0d0a;
  --color-surface: #1a1410;
  --color-surface-elevated: #241e18;
  --color-surface-hover: #2e2520;
  --color-border: #2e2520;

  --color-accent-primary: #da4b2c;
  --color-accent-primary-hover: #c73a1f;
  --color-accent-secondary: #b8654e;
  --color-accent-soft: #2e1e18;

  --color-green-accent: #da4b2c;
  --color-green-hover: #c73a1f;
  --color-orange-accent: #b8654e;
  --color-red-accent: #da4b2c;
  --color-yellow-accent: #8a6a5e;
  --color-rose-accent: #b8654e;

  --color-text-primary: #f0ece6;
  --color-text-secondary: #a89a90;
  --color-text-muted: #6b5e58;
  --color-text-inverse: #0f0d0a;

  --color-overlay: rgba(0, 0, 0, 0.6);
  --color-toggle-inactive: #6b5e58;

  --shadow-2xs: 0 1px 2px 0 rgba(0, 0, 0, 0.15);
  --shadow-xs: 0 2px 4px 0 rgba(0, 0, 0, 0.2);
  --shadow-sm: 0 2px 8px rgba(0, 0, 0, 0.25);
  --shadow-md: 0 4px 20px rgba(218, 75, 44, 0.12);
}
```

**Step 2: Verify visually**

Run the dev server and manually set `document.documentElement.setAttribute('data-theme', 'dark')` in the browser console. Verify the page switches to the dark palette.

Run: `pnpm --filter @music-player/web dev`

**Step 3: Commit**

```bash
git add packages/web/src/styles/app.css
git commit -m "feat(web): add dark theme CSS token overrides"
```

---

### Task 2: Create `useTheme` hook

**Files:**
- Create: `packages/web/src/hooks/useTheme.ts`

**Step 1: Write the hook**

```typescript
// packages/web/src/hooks/useTheme.ts
import { useEffect, useState } from "react";

type Theme = "light" | "dark";

const STORAGE_KEY = "theme";

function getInitialTheme(): Theme {
  if (typeof window === "undefined") return "light";
  const stored = localStorage.getItem(STORAGE_KEY) as Theme | null;
  if (stored === "light" || stored === "dark") return stored;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function applyTheme(theme: Theme): void {
  document.documentElement.setAttribute("data-theme", theme);
}

export function useTheme(): { theme: Theme; toggleTheme: () => void } {
  const [theme, setTheme] = useState<Theme>(getInitialTheme);

  useEffect(() => {
    applyTheme(theme);
    localStorage.setItem(STORAGE_KEY, theme);
  }, [theme]);

  function toggleTheme(): void {
    setTheme((prev) => (prev === "light" ? "dark" : "light"));
  }

  return { theme, toggleTheme };
}
```

**Step 2: Type-check**

Run: `pnpm -r typecheck`
Expected: No errors.

**Step 3: Commit**

```bash
git add packages/web/src/hooks/useTheme.ts
git commit -m "feat(web): add useTheme hook with localStorage persistence"
```

---

### Task 3: Prevent flash-of-wrong-theme on page load

The `useTheme` hook runs after React hydration, which can cause a brief flash of the light theme on dark-mode users' first paint. Fix this by injecting an inline script into the HTML `<head>` that applies the theme attribute synchronously before any paint.

**Files:**
- Modify: `packages/web/app.tsx` or the root HTML entry point

**Step 1: Find the root HTML entry**

The TanStack Start entry is typically `packages/web/src/router.tsx` or a root layout file. Run:

```bash
find packages/web/src -name "*.tsx" | xargs grep -l "<!DOCTYPE\|<html\|createRootRoute\|RootDocument" 2>/dev/null | head -5
```

Look for the file that renders `<html>`, `<head>`, and `<body>`. It is typically `packages/web/src/routes/__root.tsx`.

**Step 2: Read the root file**

Read the file found in Step 1 to understand its structure before modifying.

**Step 3: Add the inline script**

Inside the `<head>` element (before any CSS links), add this inline script. It runs synchronously before the browser paints:

```tsx
<script
  // biome-ignore lint/security/noDangerouslySetInnerHtml: intentional inline theme init
  dangerouslySetInnerHTML={{
    __html: `(function(){var t=localStorage.getItem('theme');if(t==='dark'||(!t&&window.matchMedia('(prefers-color-scheme:dark)').matches)){document.documentElement.setAttribute('data-theme','dark');}})();`,
  }}
/>
```

Place this as the **first child** of `<head>` so it executes before stylesheets load.

**Step 4: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors. The biome-ignore comment suppresses the `noDangerouslySetInnerHtml` lint rule for this intentional case.

**Step 5: Commit**

```bash
git add packages/web/src/routes/__root.tsx
git commit -m "feat(web): add inline theme init script to prevent flash on load"
```

---

### Task 4: Add theme toggle button to `PageWrapper.tsx`

**Files:**
- Modify: `packages/web/src/components/PageWrapper.tsx`

**Step 1: Add the toggle button to `SharedHeader`**

The toggle button goes in the `<div className="flex flex-wrap items-center gap-2 sm:gap-3">` row alongside the existing stat badges. Add it as the **last item** in that row.

Import `Moon` and `Sun` from `lucide-react`, and import `useTheme` from the hooks:

```typescript
import { Moon, Sun } from "lucide-react";
import { useTheme } from "../hooks/useTheme.js";
```

Inside `SharedHeader`, call the hook:

```typescript
const { theme, toggleTheme } = useTheme();
```

Add the toggle button at the end of the stat badges row:

```tsx
<button
  type="button"
  onClick={toggleTheme}
  className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-surface shadow-2xs transition-colors hover:bg-surface-hover"
  aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
>
  {theme === "dark" ? (
    <Sun className="h-4 w-4 text-accent-primary" />
  ) : (
    <Moon className="h-4 w-4 text-text-secondary" />
  )}
</button>
```

**Step 2: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors.

**Step 3: Verify manually**

Open the app in a browser. The sun/moon button should appear in the header. Clicking it should toggle the theme instantly. Reloading should preserve the choice.

**Step 4: Commit**

```bash
git add packages/web/src/components/PageWrapper.tsx
git commit -m "feat(web): add sun/moon theme toggle button to header"
```

---

### Task 5: Fix guided-demo colors for dark mode

The `guided-demo.css` file has hardcoded green (`rgba(29, 185, 84, ...)`) glow values and a hardcoded dark green background (`#1a2a1e`). These look fine on light backgrounds but clash on the dark theme. Update them to use the terracotta accent palette so they work on both themes.

**Files:**
- Modify: `packages/web/src/styles/guided-demo.css`

**Step 1: Replace hardcoded green values**

Make these replacements throughout the file:

1. `.driver-active-element` box-shadow: replace `rgba(29, 185, 84, ...)` values with `rgba(218, 75, 44, ...)` (terracotta):

```css
.driver-active-element {
  outline: 2px solid var(--color-accent-primary) !important;
  outline-offset: 4px !important;
  box-shadow:
    0 0 0 4px rgba(218, 75, 44, 0.3),
    0 0 20px rgba(218, 75, 44, 0.25),
    0 0 40px rgba(218, 75, 44, 0.1) !important;
  animation: guided-demo-pulse 2s ease-in-out infinite !important;
}

@keyframes guided-demo-pulse {
  0%, 100% {
    box-shadow:
      0 0 0 4px rgba(218, 75, 44, 0.3),
      0 0 20px rgba(218, 75, 44, 0.25),
      0 0 40px rgba(218, 75, 44, 0.1);
  }
  50% {
    box-shadow:
      0 0 0 6px rgba(218, 75, 44, 0.5),
      0 0 30px rgba(218, 75, 44, 0.4),
      0 0 60px rgba(218, 75, 44, 0.2);
  }
}
```

2. `.guided-demo-popover.driver-popover` background gradient: replace `#1a2a1e` with `var(--color-surface-elevated)` and border with terracotta:

```css
.guided-demo-popover.driver-popover {
  background: var(--color-surface-elevated);
  border: 1.5px solid rgba(218, 75, 44, 0.4);
  border-radius: 14px;
  padding: 20px;
  max-width: 380px;
  box-shadow:
    0 0 0 1px rgba(218, 75, 44, 0.15),
    0 8px 32px rgba(0, 0, 0, 0.4),
    0 0 60px rgba(218, 75, 44, 0.08);
  animation: guided-demo-popover-in 0.3s ease-out;
}
```

3. `::before` gradient bar: replace `#4ade80` with `#e07a5e` (lighter terracotta) and remove `--color-yellow-accent` mid-stop:

```css
.guided-demo-popover.driver-popover::before {
  background: linear-gradient(
    90deg,
    var(--color-accent-primary),
    #e07a5e,
    var(--color-accent-secondary),
    var(--color-accent-primary)
  );
  background-size: 200% 100%;
  animation: guided-demo-gradient-shift 3s linear infinite;
}
```

4. Replace all remaining `rgba(29, 185, 84, ...)` values with `rgba(218, 75, 44, ...)` at the same opacity.

5. `.guided-demo-progress` color: already uses `var(--color-green-accent)` which maps to terracotta in dark mode — no change needed.

6. `.driver-popover-arrow` border colors: replace `#1a2a1e` with `var(--color-surface-elevated)`:

```css
.guided-demo-popover .driver-popover-arrow-side-left,
.guided-demo-popover .driver-popover-arrow-side-right,
.guided-demo-popover .driver-popover-arrow-side-top,
.guided-demo-popover .driver-popover-arrow-side-bottom {
  border-color: var(--color-surface-elevated);
}
```

7. `.guided-demo-btn-primary` gradient: replace `#1ed760` with `#e07a5e`:

```css
.guided-demo-btn-primary {
  background: linear-gradient(135deg, var(--color-accent-primary), #e07a5e);
  color: var(--color-text-inverse);
  box-shadow: 0 2px 12px rgba(218, 75, 44, 0.4);
}

.guided-demo-btn-primary:hover {
  box-shadow: 0 4px 20px rgba(218, 75, 44, 0.5);
}
```

**Step 2: Type-check and lint**

Run: `pnpm lint`
Expected: No errors.

**Step 3: Commit**

```bash
git add packages/web/src/styles/guided-demo.css
git commit -m "feat(web): update guided-demo styles to terracotta palette for dark mode compat"
```

---

### Task 6: Final verification

**Step 1: Full type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors.

**Step 2: Manual acceptance criteria walkthrough**

Test each criterion:

- [ ] Dark theme colors match the approved token table (inspect in DevTools)
- [ ] Toggle button visible in header on all pages (check `/`, `/admin`, `/leaderboard`)
- [ ] Clicking toggle switches instantly (no repaint delay)
- [ ] Reload page — theme persists (check localStorage `theme` key)
- [ ] Clear localStorage, set OS to dark — dark mode loads automatically
- [ ] No flicker on page load (disable JS throttling, hard reload)
- [ ] All components render correctly in dark mode (scan for any hardcoded `#fff` or `bg-white`)
- [ ] Guided demo tour visible in dark mode (trigger demo mode, check popover colors)
- [ ] Reduced motion respected (system setting → doodle animations pause)

**Step 3: Scan for hardcoded light colors**

Run this to catch any remaining hardcoded whites or lights that won't adapt to dark mode:

```bash
grep -r "bg-white\|text-white\b\|bg-gray-\|bg-zinc-\|text-gray-\|text-zinc-" packages/web/src/components/ --include="*.tsx" -l
```

If any files appear, read them and check if those classes need a `dark:` override or should be replaced with a semantic token (`bg-surface-elevated`, `text-text-primary`, etc.).

**Step 4: Final commit**

```bash
git add -p  # Stage any remaining fixes
git commit -m "fix(web): resolve dark mode edge cases found in manual QA"
```
