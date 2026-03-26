# Silentium Branding Rebrand Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** Transform the Music Player UI from dark Spotify-inspired theme to warm minimalism with Silentium Vietnam branding (Okulara-inspired: light cream backgrounds, terracotta accents, DM Sans + DM Serif Display typography).

**Architecture:** Update CSS custom properties in Tailwind v4 theme, modify key components (Sidebar, PageWrapper, Login, SongList), and refresh the design file. No server changes needed - purely frontend UI rebrand.

**Tech Stack:** Tailwind CSS v4 (CSS-based config), React 19, TanStack Start, DM Sans + DM Serif Display fonts

---

## Prerequisites

Before starting, ensure you understand:
- Tailwind v4 uses CSS-based theming via `@theme` block
- The project uses CSS custom properties (variables) for all colors
- Components use these custom properties via Tailwind classes like `bg-page-bg`, `text-green-accent`
- The final design uses Okulara-inspired warm palette with terracotta accents

---

## Task 1: Update CSS Theme Variables

**Files:**
- Modify: `packages/web/src/styles/app.css:1-42`

**Step 1: Update the theme block with Okulara brand colors**

Replace the entire `@theme` block:

```css
@theme {
  /* Background colors - Okulara Warm Minimalism */
  --color-page-bg: #f7f5f0;
  --color-surface: #fcf9f2;
  --color-surface-elevated: #ffffff;
  --color-surface-hover: #f5f0e8;
  --color-border: #e8e4dc;

  /* Accent colors - Terracotta palette */
  --color-accent-primary: #da4b2c;
  --color-accent-primary-hover: #c73a1f;
  --color-accent-secondary: #d48572;
  --color-accent-soft: #f5e5e1;

  /* Legacy accent mappings for compatibility */
  --color-green-accent: #da4b2c;
  --color-green-hover: #c73a1f;
  --color-orange-accent: #d48572;
  --color-red-accent: #da4b2c;
  --color-yellow-accent: #c7a79d;
  --color-blue-accent: #4a9eff;
  --color-amber-accent: #c7a79d;
  --color-rose-accent: #d48572;
  --color-sky-accent: #38bdf8;

  /* Text colors */
  --color-text-primary: #1d1d1f;
  --color-text-secondary: #6b6b6b;
  --color-text-muted: #9e908a;
  --color-text-inverse: #ffffff;

  /* Utility colors */
  --color-overlay: rgba(29, 29, 31, 0.4);
  --color-toggle-inactive: #9e908a;

  /* Typography - DM Sans + DM Serif Display */
  --font-jakarta: "DM Sans", sans-serif;
  --font-serif: "DM Serif Display", serif;

  /* Typography scale */
  --text-2xs: 0.5625rem;
  --text-xs-tight: 0.625rem;
  --text-xs-plus: 0.6875rem;
  --text-sm-tight: 0.75rem;
  --text-sm-plus: 0.8125rem;
  --text-xl-plus: 1.75rem;
  --text-2xl-plus: 2rem;

  /* Spacing tokens */
  --spacing-bar-height: 72px;
  --spacing-song-info-width: 300px;

  /* Shadows */
  --shadow-card: 0 4px 20px rgba(218, 75, 44, 0.08);
  --shadow-item: 0 2px 8px rgba(29, 29, 31, 0.05);

  /* Gradient for overlays */
  --gradient-page-bg-overlay: linear-gradient(
    to bottom,
    color-mix(in srgb, var(--color-page-bg) 0%, transparent) 0%,
    color-mix(in srgb, var(--color-page-bg) 67%, transparent) 65%,
    color-mix(in srgb, var(--color-page-bg) 93%, transparent) 100%
  );
}
```

**Step 2: Update focus-ring utility**

Replace line 45-47:

```css
@layer utilities {
  .focus-ring {
    @apply focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary focus-visible:ring-offset-2 focus-visible:ring-offset-page-bg;
  }

  .song-item-accent {
    @apply relative;
  }

  .song-item-accent::after {
    content: '';
    @apply absolute right-0 top-0 bottom-0 w-[3px] bg-accent-primary rounded-full;
  }
}
```

**Step 3: Update scrollbar colors**

Replace lines 55 and 70:

```css
@media (pointer: fine) {
  * {
    scrollbar-width: thin;
    scrollbar-color: var(--color-border) transparent;
  }
}

@media (pointer: fine) {
  ::-webkit-scrollbar {
    width: 6px;
    height: 6px;
  }

  ::-webkit-scrollbar-track {
    background: transparent;
  }

  ::-webkit-scrollbar-thumb {
    background-color: var(--color-border);
    border-radius: 9999px;
  }

  ::-webkit-scrollbar-thumb:hover {
    background-color: var(--color-text-muted);
  }

  ::-webkit-scrollbar-corner {
    background: transparent;
  }
}
```

**Step 4: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 5: Commit**

```bash
git add packages/web/src/styles/app.css
git commit -m "feat(web): update theme to Okulara warm minimalism with terracotta accents"
```

---

## Task 2: Update Font Import

**Files:**
- Modify: `packages/web/src/routes/__root.tsx` (find font import)

**Step 1: Read the root file to find font imports**

Run: `cat packages/web/src/routes/__root.tsx | head -30`

**Step 2: Update Google Fonts import**

Replace Plus Jakarta Sans with DM Sans + DM Serif Display. Look for a line like:
```typescript
import { GoogleFonts } from "@/components/GoogleFonts.js";
```

Or a link tag in the HTML head. Update to:
- Remove: Plus Jakarta Sans
- Add: DM Sans (400, 500, 600, 700) + DM Serif Display (400)

If using GoogleFonts component, update the font configuration:
```typescript
const fonts = [
  { family: "DM Sans", weights: [400, 500, 600, 700] },
  { family: "DM Serif Display", weights: [400] },
  { family: "JetBrains Mono", weights: [400, 500, 600] },
];
```

If using a link tag in HTML, update:
```html
<link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=DM+Serif+Display&family=JetBrains+Mono:wght@400;500;600&display=swap" rel="stylesheet">
```

**Step 3: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 4: Commit**

```bash
git add packages/web/src/routes/__root.tsx
git commit -m "feat(web): add DM Sans and DM Serif Display fonts"
```

---

## Task 3: Update Sidebar Component

**Files:**
- Modify: `packages/web/src/components/Sidebar.tsx`

**Step 1: Read the Sidebar file**

Run: `head -50 packages/web/src/components/Sidebar.tsx`

**Step 2: Update imports**

Remove Radio icon import if present, keep other icons.

**Step 3: Update nav item variants for new theme**

Replace nav item variant styles:

```typescript
const navItemVariants: Record<"active" | "inactive", string> = {
  active: "bg-accent-soft",
  inactive: "hover:bg-surface-hover",
};

const navIconVariants: Record<"active" | "inactive", string> = {
  active: "text-accent-primary",
  inactive: "text-text-secondary",
};

const navLabelVariants: Record<"active" | "inactive", string> = {
  active: "text-text-primary",
  inactive: "text-text-secondary",
};
```

**Step 4: Update sidebar background and logo area**

Replace the sidebar and logo markup:

```typescript
<aside
  className={`fixed inset-y-0 left-0 z-50 w-60 shrink-0 flex-col bg-surface px-4 pt-6 pb-20 transform transition-transform duration-200 ease-out md:static md:h-full md:flex-col md:translate-x-0 md:flex border-r border-border ${open ? "flex translate-x-0" : "-translate-x-full hidden md:flex"}`}
>
  <div className="flex items-center justify-between px-2 pb-6 md:justify-center">
    <div className="flex items-center gap-1">
      {/* Logo wordmark style with decorative dots */}
      <span className="font-serif text-2xl text-text-primary tracking-tight">
        silentium
      </span>
      <div className="flex flex-col gap-1 mt-1">
        <span className="w-1.5 h-1.5 rounded-full bg-accent-primary" />
        <span className="w-1 h-1 rounded-full bg-accent-secondary" />
      </div>
      {user?.slack_id === DEV_USER_SLACK_ID && (
        <span className="rounded bg-accent-soft px-1.5 py-0.5 font-jakarta text-[10px] font-semibold text-accent-primary ml-2">
          dev
        </span>
      )}
    </div>
```

**Step 5: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 6: Commit**

```bash
git add packages/web/src/components/Sidebar.tsx
git commit -m "feat(web): update Sidebar with wordmark logo and decorative dots"
```

---

## Task 4: Update PageWrapper Component

**Files:**
- Modify: `packages/web/src/components/PageWrapper.tsx`

**Step 1: Read the file**

Run: `cat packages/web/src/components/PageWrapper.tsx`

**Step 2: Update header styling**

Update the greeting/header to use DM Serif Display and terracotta color:

```typescript
<h1 className="font-serif text-3xl text-accent-primary">
  Good afternoon!
</h1>
```

**Step 3: Update stat card styling**

Update stat cards to use warm cream surface with terracotta-tinted shadows:

```typescript
<div className="bg-surface rounded-[20px] shadow-[0_4px_20px_rgba(218,75,44,0.08)] p-6">
  <div className="text-4xl font-bold text-accent-primary">{value}</div>
  <div className="text-text-secondary text-sm">{label}</div>
</div>
```

**Step 4: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 5: Commit**

```bash
git add packages/web/src/components/PageWrapper.tsx
git commit -m "feat(web): update PageWrapper with DM Serif Display headers and terracotta accents"
```

---

## Task 5: Update Song List / Queue Components

**Files:**
- Modify: `packages/web/src/components/PlaylistQueueSection.tsx` (or similar song list component)

**Step 1: Find and read the song list component**

Run: `find packages/web/src/components -name "*.tsx" | xargs grep -l "song\|queue" -i | head -5`

**Step 2: Update song item styling**

Each song item should have:
- Warm cream background (`bg-surface`)
- Subtle shadow (`shadow-[0_2px_8px_rgba(29,29,31,0.05)]`)
- 16px border radius (`rounded-2xl`)
- 3px terracotta accent bar on right side

Example:
```typescript
<div className="relative bg-surface rounded-2xl shadow-[0_2px_8px_rgba(29,29,31,0.05)] p-4 flex items-center gap-4">
  {/* Song content */}
  <img src={thumbnail} className="w-12 h-12 rounded-lg object-cover" />
  <div className="flex-1">
    <div className="font-semibold text-text-primary">{title}</div>
    <div className="text-text-secondary text-sm">{artist}</div>
  </div>
  {/* Vote button, etc. */}

  {/* Right accent bar */}
  <div className="absolute right-0 top-3 bottom-3 w-[3px] bg-accent-primary rounded-full" />
</div>
```

**Step 3: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 4: Commit**

```bash
git add packages/web/src/components/PlaylistQueueSection.tsx
git commit -m "feat(web): update song items with shadow and terracotta accent bar"
```

---

## Task 6: Update Login Page

**Files:**
- Modify: `packages/web/src/routes/login.tsx`

**Step 1: Read the login file**

Run: `cat packages/web/src/routes/login.tsx`

**Step 2: Update background and colors**

- Background from dark to `bg-page-bg` (light warm cream)
- Card background to `bg-surface` (warm cream)
- Primary button to `bg-accent-primary` with `hover:bg-accent-primary-hover`
- Text colors to `text-text-primary` and `text-text-secondary`

**Step 3: Update logo**

Replace radio icon logo with wordmark:
```typescript
<div className="flex items-center gap-1">
  <span className="font-serif text-4xl text-text-primary tracking-tight">
    silentium
  </span>
  <div className="flex flex-col gap-1 mt-2">
    <span className="w-2 h-2 rounded-full bg-accent-primary" />
    <span className="w-1.5 h-1.5 rounded-full bg-accent-secondary" />
  </div>
</div>
```

**Step 4: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 5: Commit**

```bash
git add packages/web/src/routes/login.tsx
git commit -m "feat(web): update Login page to Okulara light theme"
```

---

## Task 7: Update NowPlayingBar Component

**Files:**
- Modify: `packages/web/src/components/NowPlayingBar.tsx`

**Step 1: Read the file**

Run: `head -100 packages/web/src/components/NowPlayingBar.tsx`

**Step 2: Update background and styling**

Change from dark to light:
- Background: `bg-surface` (warm cream)
- Border: `border-t border-border`
- Text: `text-text-primary`, `text-text-secondary`
- Accent: `text-accent-primary` for active states

**Step 3: Update buttons and controls**

- Play/pause buttons: use `text-accent-primary` for primary action
- Volume/slider: update track colors to work on light background

**Step 4: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 5: Commit**

```bash
git add packages/web/src/components/NowPlayingBar.tsx
git commit -m "feat(web): update NowPlayingBar to Okulara light theme"
```

---

## Task 8: Update Favicon

**Files:**
- Modify: `packages/web/public/favicon.svg`

**Step 1: Read current favicon**

Run: `cat packages/web/public/favicon.svg`

**Step 2: Update colors to terracotta**

Replace green (`#1db954` or similar) with `#da4b2c` (terracotta).

Keep the same icon shape but update stroke/fill color.

**Step 3: Commit**

```bash
git add packages/web/public/favicon.svg
git commit -m "feat(web): update favicon to terracotta brand color"
```

---

## Task 9: Final Verification

**Step 1: Run full type-check**

Run: `pnpm -r typecheck`
Expected: No errors

**Step 2: Run linter**

Run: `pnpm lint`
Expected: No errors (or auto-fixable issues)

**Step 3: Run tests**

Run: `pnpm test:web`
Expected: All tests pass

**Step 4: Visual verification**

Start dev server: `pnpm dev`

Verify in browser:
- [ ] Login page shows on light warm cream background with wordmark logo + decorative dots
- [ ] Dashboard has light warm cream background (#f7f5f0)
- [ ] Sidebar is warm cream with "silentium." wordmark and dots
- [ ] Cards are warm cream (#fcf9f2) with terracotta-tinted shadows
- [ ] Song items have subtle shadow + 3px terracotta right accent bar
- [ ] "Good afternoon!" header uses DM Serif Display in terracotta
- [ ] All buttons use terracotta (#da4b2c) as primary color
- [ ] Typography uses DM Sans for body, DM Serif Display for headlines
- [ ] All text is readable on light backgrounds

**Step 5: Final commit**

```bash
git add .
git commit -m "feat(web): complete Silentium branding rebrand to Okulara warm minimalism

- Update color palette: light warm cream (#f7f5f0) background, warm cream (#fcf9f2) surfaces
- Add terracotta (#da4b2c) accents throughout
- Add DM Serif Display for editorial headlines
- Replace Plus Jakarta Sans with DM Sans for body text
- Update logo to wordmark style: silentium. with decorative dots
- Add song item shadow + terracotta right accent bar
- Transform all components to light Okulara theme
- Update favicon to terracotta color"
```

---

## Summary

This rebrand transforms the Music Player from a dark Spotify-like theme to a warm, minimalist Okulara-inspired aesthetic that reflects Silentium Vietnam's brand identity:

1. **Colors:**
   - Light warm cream background (#f7f5f0)
   - Warm cream surfaces (#fcf9f2)
   - Terracotta (#da4b2c) accents
   - Soft peach (#f5e5e1) for hover states

2. **Typography:**
   - DM Serif Display for editorial headlines
   - DM Sans for body/UI text

3. **Logo:** "silentium." wordmark with two decorative dots (terracotta + soft peach)

4. **UI Elements:**
   - Generous border radius (16-24px)
   - Terracotta-tinted card shadows
   - Song items with subtle shadow + terracotta right accent bar

All changes are purely cosmetic - no functional changes to the application logic.
