# UI/UX Optimization & Responsive Design Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** Transform SilentiumFM from a desktop-only app into a polished, responsive, accessible web application following UI/UX Pro Max and Responsive Design best practices.

**Architecture:** Mobile-first responsive overhaul using Tailwind CSS v4 breakpoints (sm/md/lg/xl). Refactor all pages to adapt from 375px mobile to 1920px+ desktop. Extract reusable UI primitives (Badge, Toggle, Modal overlay). Standardize all hardcoded colors/sizes to design tokens. Add accessibility attributes throughout. Keep existing dark Spotify-inspired theme but enhance consistency and interaction quality.

**Tech Stack:** React 19, TanStack Start, Tailwind CSS v4, Lucide React icons, Plus Jakarta Sans typography

**Design System Reference (ui-ux-pro-max):**
- Style: Dark audio theme — `#0F0F23` bg deep, `#1E1B4B` primary, `#22C55E` CTA green
- Current theme is close (Spotify-inspired `#121212` bg, `#1db954` green) — we keep it and polish it
- Typography: Plus Jakarta Sans (already in use) — standardize sizes to Tailwind scale
- Effects: 200-300ms transitions, hover color shifts, focus rings
- Pre-delivery checklist: No emojis as icons, cursor-pointer everywhere, hover transitions, focus states, responsive at 375/768/1024/1440px

---

## Phase 1: Foundation — Design Tokens & CSS Variables

### Task 1: Standardize Design Tokens in app.css

**Files:**
- Modify: `packages/web/src/styles/app.css`

**Why:** The current theme has 13 custom colors but is missing spacing tokens, font-size tokens, and some UI colors are hardcoded inline. We need a complete token set.

**Step 1: Read current app.css**

Verify current state matches expectations.

**Step 2: Add missing design tokens to app.css**

Add these tokens inside the existing `@theme` block:

```css
@import "tailwindcss";

@theme {
  /* === Existing colors (keep as-is) === */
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

  /* === NEW: Overlay color === */
  --color-overlay: rgba(0, 0, 0, 0.7);

  /* === NEW: Toggle inactive color (was hardcoded #6A6A6A) === */
  --color-toggle-inactive: #6a6a6a;
}
```

**Step 3: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 4: Commit**

```bash
git add packages/web/src/styles/app.css
git commit -m "feat: add overlay and toggle design tokens to app.css"
```

---

### Task 2: Replace All Hardcoded Colors with Design Tokens

**Files:**
- Modify: `packages/web/src/components/FlagModal.tsx`
- Modify: `packages/web/src/components/SkipModal.tsx`
- Modify: `packages/web/src/routes/_app/admin/users.tsx`
- Modify: `packages/web/src/routes/_app/admin/blacklist.tsx`
- Modify: `packages/web/src/routes/_app/admin/flagged.tsx`

**Why:** Several components use inline `style={{ backgroundColor: "rgba(0,0,0,0.7)" }}` and hardcoded hex values like `bg-[#282828]`, `bg-[#1E1E1E]`, `text-[#B3B3B3]`, `bg-[#6A6A6A]` instead of the design token classes.

**Step 1: Search and catalog all hardcoded colors**

Search the web package for:
- `rgba(` patterns in style attributes
- `bg-[#` patterns in className
- `text-[#` patterns in className
- `border-[#` patterns in className
- `#6A6A6A` (toggle inactive dot)

**Step 2: Replace in FlagModal.tsx and SkipModal.tsx**

Replace modal overlays:
```tsx
// OLD
style={{ backgroundColor: "rgba(0,0,0,0.7)" }}

// NEW
className="bg-overlay"  // using the new token
```

Replace hardcoded surface colors:
```tsx
// OLD: bg-[#282828] → NEW: bg-surface-elevated
// OLD: bg-[#1E1E1E] → NEW: bg-surface
// OLD: text-[#B3B3B3] → NEW: text-text-secondary
```

**Step 3: Replace toggle inactive color in admin pages**

In users.tsx, blacklist.tsx:
```tsx
// OLD: bg-[#6A6A6A]
// NEW: bg-toggle-inactive
```

**Step 4: Replace overlay in blacklist.tsx**

```tsx
// OLD: bg-black/60
// NEW: bg-overlay
```

**Step 5: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`

**Step 6: Commit**

```bash
git add packages/web/src/components/ packages/web/src/routes/_app/admin/
git commit -m "refactor: replace hardcoded colors with design token classes"
```

---

## Phase 2: Responsive Layout — Core Shell

### Task 3: Make the App Shell Responsive (Sidebar + Main)

**Files:**
- Modify: `packages/web/src/routes/_app.tsx`
- Modify: `packages/web/src/components/Sidebar.tsx`

**Why:** The app shell has a fixed `w-60` sidebar and `px-10 py-8` main content with no responsive breakpoints. On mobile, the sidebar should collapse into a hamburger menu. On tablet, it should be an overlay.

**Step 1: Read current _app.tsx and Sidebar.tsx**

Understand current layout structure.

**Step 2: Add mobile hamburger state to _app.tsx**

```tsx
// Add state for mobile sidebar toggle
const [sidebarOpen, setSidebarOpen] = useState(false);
```

Update the layout container:
```tsx
<div className="flex h-dvh w-full bg-page-bg">
  {/* Mobile overlay */}
  {sidebarOpen && (
    <div
      className="fixed inset-0 z-40 bg-overlay md:hidden"
      onClick={() => setSidebarOpen(false)}
    />
  )}

  {/* Sidebar: hidden on mobile, visible on md+ */}
  <Sidebar
    open={sidebarOpen}
    onClose={() => setSidebarOpen(false)}
  />

  <main className="flex flex-1 flex-col gap-5 overflow-y-auto px-4 py-4 md:gap-7 md:px-8 md:py-6 lg:px-10 lg:py-8">
    {/* Mobile header with hamburger */}
    <div className="flex items-center gap-3 md:hidden">
      <button
        type="button"
        onClick={() => setSidebarOpen(true)}
        className="flex h-10 w-10 items-center justify-center rounded-lg text-text-secondary hover:bg-surface-elevated hover:text-text-primary transition-colors"
        aria-label="Open navigation menu"
      >
        <Menu size={20} />
      </button>
      <span className="text-lg font-bold font-jakarta text-green-accent">SilentiumFM</span>
    </div>

    <Outlet />
  </main>
</div>
```

**Step 3: Make Sidebar responsive**

Update Sidebar component to accept `open` and `onClose` props:

```tsx
interface SidebarProps {
  open: boolean;
  onClose: () => void;
}
```

Update Sidebar root element:
```tsx
<aside
  className={`
    fixed inset-y-0 left-0 z-50 w-60 shrink-0 flex-col bg-surface
    transform transition-transform duration-200 ease-out
    md:static md:translate-x-0 md:flex
    ${open ? "flex translate-x-0" : "-translate-x-full hidden md:flex"}
  `}
>
```

Add close button for mobile at top of sidebar:
```tsx
<div className="flex items-center justify-between px-6 pt-6 md:justify-start">
  {/* Logo */}
  <div className="flex items-center gap-2">
    <Radio size={20} className="text-green-accent" />
    <span className="text-lg font-bold font-jakarta text-text-primary">SilentiumFM</span>
  </div>
  {/* Close button: mobile only */}
  <button
    type="button"
    onClick={onClose}
    className="flex h-8 w-8 items-center justify-center rounded-lg text-text-muted hover:text-text-primary md:hidden transition-colors"
    aria-label="Close navigation menu"
  >
    <X size={18} />
  </button>
</div>
```

Close sidebar on navigation (add onClick to each nav link that calls `onClose()`).

**Step 4: Change h-screen to h-dvh**

In `_app.tsx`, change `h-screen` to `h-dvh` for proper mobile browser handling.

**Step 5: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`

**Step 6: Commit**

```bash
git add packages/web/src/routes/_app.tsx packages/web/src/components/Sidebar.tsx
git commit -m "feat: responsive app shell with collapsible sidebar"
```

---

### Task 4: Make Login Page Fully Responsive

**Files:**
- Modify: `packages/web/src/routes/login.tsx`

**Why:** Login already has `lg:flex` on the left panel, but the right panel uses hardcoded widths (`w-[720px]`, `w-[360px]`, `px-20 py-12`). Needs proper mobile-first approach.

**Step 1: Read current login.tsx**

**Step 2: Update right panel for mobile-first**

```tsx
// OLD: className="flex flex-1 items-center justify-center bg-surface px-20 py-12"
// NEW: className="flex flex-1 items-center justify-center bg-surface px-6 py-8 sm:px-12 md:px-20 md:py-12"

// OLD: className="flex w-[360px] flex-col gap-8"
// NEW: className="flex w-full max-w-[360px] flex-col gap-6 sm:gap-8"
```

**Step 3: Update button to be full-width on mobile**

```tsx
// Ensure button is full-width and has minimum touch target
className="flex h-[52px] w-full items-center justify-center gap-3 rounded-xl ... transition-opacity hover:opacity-90 cursor-pointer"
```

**Step 4: Move inline gradient style to Tailwind class**

Replace the inline `style={{ background: "linear-gradient(...)" }}` with a CSS class in app.css or a Tailwind arbitrary value.

**Step 5: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`

**Step 6: Commit**

```bash
git add packages/web/src/routes/login.tsx
git commit -m "feat: fully responsive login page"
```

---

## Phase 3: Responsive Pages

### Task 5: Make Dashboard Page Responsive

**Files:**
- Modify: `packages/web/src/routes/_app/index.tsx`

**Why:** Dashboard has `grid-cols-5` stats, a fixed `w-[380px]` NowPlaying panel, and a two-column layout that doesn't work on small screens.

**Step 1: Read current index.tsx**

**Step 2: Make StatsRow responsive**

```tsx
// OLD: className="grid grid-cols-5 gap-4"
// NEW: className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5 md:gap-4"
```

On mobile (2 cols), hide the least important stat card (e.g., "Active Users") with `hidden sm:flex`.

**Step 3: Make NowPlaying + UpNext layout responsive**

```tsx
// OLD: className="flex flex-1 gap-6"
// NEW: className="flex flex-col gap-4 lg:flex-row lg:gap-6"

// OLD NowPlaying: className="flex w-[380px] shrink-0 flex-col ..."
// NEW: className="flex w-full shrink-0 flex-col lg:w-[380px] ..."
```

**Step 4: Make StatCard font sizes responsive**

```tsx
// OLD: className="font-mono text-[32px] font-bold"
// NEW: className="font-mono text-xl font-bold md:text-2xl lg:text-[32px]"
```

**Step 5: Make page heading responsive**

```tsx
// OLD: className="text-[28px] font-bold font-jakarta"
// NEW: className="text-xl font-bold font-jakarta md:text-2xl lg:text-[28px]"
```

**Step 6: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`

**Step 7: Commit**

```bash
git add packages/web/src/routes/_app/index.tsx
git commit -m "feat: responsive dashboard layout"
```

---

### Task 6: Make Voting Page Responsive

**Files:**
- Modify: `packages/web/src/routes/_app/voting.tsx`

**Why:** Voting uses `grid-cols-3` with no responsive breakpoints. Cards need to stack on mobile (1 col), go 2-wide on tablet, 3+ on desktop.

**Step 1: Read current voting.tsx**

**Step 2: Make song grid responsive**

```tsx
// OLD: className="grid grid-cols-3 gap-4"
// NEW: className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:gap-4 lg:grid-cols-3 xl:grid-cols-4"
```

**Step 3: Make filter buttons scrollable on mobile**

```tsx
// OLD: className="flex gap-2"
// NEW: className="flex gap-2 overflow-x-auto pb-1 -mb-1"
```

**Step 4: Make song card image height responsive**

```tsx
// OLD: className="h-40 w-full rounded-lg object-cover"
// NEW: className="h-36 w-full rounded-lg object-cover sm:h-40"
```

**Step 5: Ensure vote buttons have min touch target 44px on mobile**

```tsx
// Ensure pill buttons are at least 44px tall on mobile
className="flex min-h-[44px] items-center gap-1.5 rounded-full px-3 py-1.5 ... sm:min-h-0"
```

**Step 6: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`

**Step 7: Commit**

```bash
git add packages/web/src/routes/_app/voting.tsx
git commit -m "feat: responsive voting grid with mobile-first layout"
```

---

### Task 7: Make Playlist Page Responsive

**Files:**
- Modify: `packages/web/src/routes/_app/playlist.tsx`

**Why:** Playlist uses a table-like layout with fixed column widths. On mobile, this overflows. Need horizontal scroll or card-based view on small screens.

**Step 1: Read current playlist.tsx**

**Step 2: Add horizontal scroll wrapper for the table on mobile**

```tsx
// Wrap the table section in a scroll container
<div className="overflow-x-auto -mx-4 px-4 md:mx-0 md:px-0">
  {/* existing table head and rows */}
</div>
```

**Step 3: Hide non-essential columns on mobile**

```tsx
// Duration column: hidden on mobile
<span className="hidden w-16 shrink-0 text-right sm:block">...</span>

// Thumbnail column: smaller on mobile
className="h-10 w-16 shrink-0 rounded object-cover sm:w-20"
```

**Step 4: Make page header responsive**

```tsx
// OLD: className="flex items-center justify-between"
// NEW: className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
```

**Step 5: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`

**Step 6: Commit**

```bash
git add packages/web/src/routes/_app/playlist.tsx
git commit -m "feat: responsive playlist table with mobile scroll"
```

---

### Task 8: Make History Page Responsive

**Files:**
- Modify: `packages/web/src/routes/_app/history.tsx`

**Why:** History has a fixed `w-64` date sidebar + main content in a flex row. On mobile, the date list should be horizontal/dropdown or stacked above content.

**Step 1: Read current history.tsx**

**Step 2: Make two-panel layout responsive**

```tsx
// OLD: className="flex flex-1 gap-6"
// NEW: className="flex flex-col gap-4 md:flex-row md:gap-6"
```

**Step 3: Make date list horizontal on mobile**

```tsx
// OLD: className="flex w-64 shrink-0 flex-col ..."
// NEW: className="flex w-full shrink-0 flex-row gap-2 overflow-x-auto pb-2 md:w-64 md:flex-col md:overflow-y-auto md:pb-0"
```

Date buttons become horizontal scrollable chips on mobile.

**Step 4: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`

**Step 5: Commit**

```bash
git add packages/web/src/routes/_app/history.tsx
git commit -m "feat: responsive history with horizontal date scroll on mobile"
```

---

### Task 9: Make Leaderboard Page Responsive

**Files:**
- Modify: `packages/web/src/routes/_app/leaderboard.tsx`

**Why:** Leaderboard has two panels: rankings (flex-1) and achievements (`w-[400px]`). On mobile, achievements should stack below rankings.

**Step 1: Read current leaderboard.tsx**

**Step 2: Make two-panel layout responsive**

```tsx
// OLD: className="flex flex-1 gap-6"
// NEW: className="flex flex-col gap-4 lg:flex-row lg:gap-6"

// OLD achievement panel: className="flex w-[400px] shrink-0 flex-col ..."
// NEW: className="flex w-full shrink-0 flex-col lg:w-[400px] ..."
```

**Step 3: Make period tabs scrollable on mobile**

```tsx
className="flex gap-1 overflow-x-auto"
```

**Step 4: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`

**Step 5: Commit**

```bash
git add packages/web/src/routes/_app/leaderboard.tsx
git commit -m "feat: responsive leaderboard with stacked mobile layout"
```

---

### Task 10: Make Add Song Page Responsive

**Files:**
- Modify: `packages/web/src/routes/_app/add.tsx`

**Why:** Add page likely has fixed-width form containers and preview panels that need responsive treatment.

**Step 1: Read current add.tsx**

**Step 2: Make form container responsive**

Ensure the form input area and preview panel are full-width on mobile, side-by-side or stacked on larger screens. Adjust padding and widths.

**Step 3: Make recent submissions list responsive**

If it uses a grid or fixed-width items, add responsive breakpoints.

**Step 4: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`

**Step 5: Commit**

```bash
git add packages/web/src/routes/_app/add.tsx
git commit -m "feat: responsive add song page"
```

---

### Task 11: Make Admin Pages Responsive

**Files:**
- Modify: `packages/web/src/routes/_app/admin/users.tsx`
- Modify: `packages/web/src/routes/_app/admin/blacklist.tsx`
- Modify: `packages/web/src/routes/_app/admin/flagged.tsx`

**Why:** Admin pages use fixed-width panels (e.g., `w-120`, `w-105`) and admin nav tabs that don't wrap on mobile.

**Step 1: Read all admin pages**

**Step 2: Make AdminNav responsive**

```tsx
// Wrap nav tabs in a scrollable container on mobile
className="flex gap-1 overflow-x-auto"
```

**Step 3: Make modal widths responsive**

```tsx
// OLD: className="w-120" (BlockSongModal)
// NEW: className="w-full max-w-[480px] mx-4"
```

**Step 4: Make user list responsive**

Ensure user rows work well at narrow widths (truncate names, stack info).

**Step 5: Make blacklist genre toggles responsive**

```tsx
// OLD: className="w-105"
// NEW: className="w-full lg:w-[420px]"
```

**Step 6: Make flagged song rows responsive**

Ensure checkbox, thumbnail, info stack properly on narrow screens.

**Step 7: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`

**Step 8: Commit**

```bash
git add packages/web/src/routes/_app/admin/
git commit -m "feat: responsive admin pages"
```

---

## Phase 4: Accessibility & Interaction Polish

### Task 12: Add cursor-pointer to All Interactive Elements

**Files:**
- Modify: All component and route files with clickable elements

**Why:** The codebase has 0 `cursor-pointer` usages. All clickable cards, buttons, toggles, and nav items need cursor feedback per UI/UX Pro Max guidelines.

**Step 1: Search for all clickable elements missing cursor-pointer**

Search for `onClick` handlers and `<button` elements that don't have `cursor-pointer`.

**Step 2: Add cursor-pointer to all interactive elements**

Categories to update:
- All `<button>` elements: add `cursor-pointer` to className
- All clickable cards/rows with `onClick`: add `cursor-pointer`
- Navigation links: add `cursor-pointer`
- Toggle buttons: add `cursor-pointer`
- Filter buttons: add `cursor-pointer`

**Step 3: Lint**

Run: `pnpm lint`

**Step 4: Commit**

```bash
git add packages/web/src/
git commit -m "feat: add cursor-pointer to all interactive elements"
```

---

### Task 13: Add Accessibility Attributes

**Files:**
- Modify: `packages/web/src/components/FlagModal.tsx`
- Modify: `packages/web/src/components/SkipModal.tsx`
- Modify: `packages/web/src/routes/_app/voting.tsx`
- Modify: `packages/web/src/routes/_app/playlist.tsx`
- Modify: `packages/web/src/routes/_app/leaderboard.tsx`
- Modify: `packages/web/src/routes/_app/admin/blacklist.tsx`

**Why:** The app has only 10 aria attributes across the entire codebase and 0 role attributes. Modals lack `role="dialog"` and `aria-modal="true"`. Interactive elements need ARIA labels.

**Step 1: Add role="dialog" and aria-modal to all modals**

Update FlagModal, SkipModal, and BlacklistModal:
```tsx
<div
  role="dialog"
  aria-modal="true"
  aria-label="Flag song"
  className="..."
>
```

**Step 2: Add aria-label to icon-only buttons**

Search for buttons with only an icon child and no aria-label. Add descriptive labels.

**Step 3: Add semantic landmarks**

- Sidebar: already uses `<aside>` (good)
- Main content: already uses `<main>` (good)
- Add `<nav>` wrapper for navigation lists if missing
- Add `aria-label` to nav elements

**Step 4: Add focus-visible styles**

Add a global focus-visible utility in app.css:
```css
@layer utilities {
  .focus-ring {
    @apply focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-accent focus-visible:ring-offset-2 focus-visible:ring-offset-page-bg;
  }
}
```

Apply `focus-ring` class to key interactive elements (buttons, links, inputs).

**Step 5: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`

**Step 6: Commit**

```bash
git add packages/web/src/
git commit -m "feat: improve accessibility with ARIA attributes and focus styles"
```

---

### Task 14: Enhance Hover States & Transitions

**Files:**
- Modify: Various component and route files

**Why:** Hover states exist but are inconsistent. Some use `hover:opacity-90` (too subtle), others `hover:bg-surface-hover`. Need consistent, smooth transitions per UI/UX Pro Max guidelines (150-300ms).

**Step 1: Standardize button hover patterns**

Primary buttons (green):
```tsx
className="... bg-green-accent hover:bg-green-hover transition-colors duration-200"
// Remove hover:opacity-90 pattern, use proper color change
```

Secondary buttons (surface):
```tsx
className="... bg-surface-elevated hover:bg-surface-hover transition-colors duration-200"
```

Danger buttons (red):
```tsx
className="... bg-red-accent hover:brightness-110 transition-all duration-200"
```

**Step 2: Add transition to nav items**

Ensure all Sidebar nav items have `transition-colors duration-200`.

**Step 3: Add subtle scale on card hover (voting cards)**

```tsx
className="... hover:bg-surface-elevated transition-all duration-200"
```

**Step 4: Ensure all transitions include duration**

Search for `transition-colors` without `duration-*` and add `duration-200`.

**Step 5: Add prefers-reduced-motion support in app.css**

```css
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
  }
}
```

**Step 6: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`

**Step 7: Commit**

```bash
git add packages/web/src/
git commit -m "feat: enhance hover states and add reduced-motion support"
```

---

## Phase 5: Typography & Visual Consistency

### Task 15: Standardize Font Sizes

**Files:**
- Modify: All route and component files with custom `text-[Xpx]` sizes

**Why:** The codebase mixes arbitrary pixel sizes (`text-[28px]`, `text-[22px]`, `text-[15px]`, `text-[13px]`, `text-[11px]`, `text-[10px]`) with Tailwind's scale. Standardize to Tailwind's built-in scale for consistency.

**Mapping:**
| Custom | Tailwind | Usage |
|--------|----------|-------|
| `text-[32px]` | `text-3xl` (30px) or keep `text-[32px]` for stat values | Large stat numbers |
| `text-[28px]` | `text-2xl` (24px) or `text-[28px]` for page headings | Page headings |
| `text-[22px]` | `text-xl` (20px) | Song titles in player |
| `text-[18px]` | `text-lg` (18px) | Section headers |
| `text-[15px]` | `text-sm` (14px) or `text-base` (16px) | Card titles |
| `text-[14px]` | `text-sm` (14px) | Body text |
| `text-[13px]` | `text-xs` (12px) or `text-sm` (14px) | Secondary text |
| `text-[12px]` | `text-xs` (12px) | Small text |
| `text-[11px]` | `text-xs` (12px) | Table headers |
| `text-[10px]` | `text-[10px]` (keep, Tailwind has no 10px) | Tiny badges |

**Strategy:** Replace where the Tailwind equivalent is close enough. Keep custom sizes only where exact pixel control matters (stat display values). The goal is reducing unique sizes, not forcing everything to match perfectly.

**Step 1: Replace obvious mappings across all files**

Focus on:
- `text-[18px]` → `text-lg`
- `text-[14px]` → `text-sm`
- `text-[12px]` → `text-xs`

**Step 2: Leave `text-[28px]`, `text-[32px]`, `text-[10px]` as-is**

These are intentional for visual hierarchy and have no close Tailwind match.

**Step 3: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`

**Step 4: Commit**

```bash
git add packages/web/src/
git commit -m "refactor: standardize font sizes to Tailwind scale"
```

---

### Task 16: Add Loading Skeletons

**Files:**
- Create: `packages/web/src/components/Skeleton.tsx`
- Modify: `packages/web/src/routes/_app/index.tsx`
- Modify: `packages/web/src/routes/_app/voting.tsx`
- Modify: `packages/web/src/routes/_app/playlist.tsx`

**Why:** Most pages show nothing during data loading. Add lightweight skeleton placeholders for the main content areas.

**Step 1: Create a reusable Skeleton primitive**

```tsx
interface SkeletonProps {
  className?: string;
}

export function Skeleton({ className = "" }: SkeletonProps): JSX.Element {
  return (
    <div
      className={`animate-pulse rounded-lg bg-surface-elevated ${className}`}
    />
  );
}
```

**Step 2: Add skeleton for Dashboard stats**

When `isLoading` is true, render 5 skeleton stat cards:
```tsx
<div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5 md:gap-4">
  {Array.from({ length: 5 }).map((_, i) => (
    <Skeleton key={i} className="h-24 rounded-xl" />
  ))}
</div>
```

**Step 3: Add skeleton for Voting grid**

```tsx
<div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:gap-4 lg:grid-cols-3">
  {Array.from({ length: 6 }).map((_, i) => (
    <Skeleton key={i} className="h-64 rounded-xl" />
  ))}
</div>
```

**Step 4: Add skeleton for Playlist rows**

```tsx
<div className="flex flex-col gap-2">
  {Array.from({ length: 8 }).map((_, i) => (
    <Skeleton key={i} className="h-14 rounded-lg" />
  ))}
</div>
```

**Step 5: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`

**Step 6: Commit**

```bash
git add packages/web/src/components/Skeleton.tsx packages/web/src/routes/_app/
git commit -m "feat: add loading skeleton components"
```

---

## Phase 6: Modal & Component Extraction

### Task 17: Extract Reusable Modal Overlay Component

**Files:**
- Create: `packages/web/src/components/ModalOverlay.tsx`
- Modify: `packages/web/src/components/FlagModal.tsx`
- Modify: `packages/web/src/components/SkipModal.tsx`
- Modify: `packages/web/src/routes/_app/admin/blacklist.tsx`

**Why:** Three different modals duplicate the overlay+centered-card pattern with slightly different implementations. Extract a shared component.

**Step 1: Create ModalOverlay component**

```tsx
import type { ReactNode } from "react";

interface ModalOverlayProps {
  children: ReactNode;
  onClose: () => void;
}

export function ModalOverlay({ children, onClose }: ModalOverlayProps): JSX.Element {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-overlay"
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md mx-4" onClick={(e) => e.stopPropagation()}>
        {children}
      </div>
    </div>
  );
}
```

**Step 2: Refactor FlagModal to use ModalOverlay**

Replace the outer div + inner div pattern with `<ModalOverlay>`.

**Step 3: Refactor SkipModal to use ModalOverlay**

Same pattern.

**Step 4: Refactor BlockSongModal to use ModalOverlay**

Same pattern.

**Step 5: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`

**Step 6: Commit**

```bash
git add packages/web/src/components/ModalOverlay.tsx packages/web/src/components/FlagModal.tsx packages/web/src/components/SkipModal.tsx packages/web/src/routes/_app/admin/blacklist.tsx
git commit -m "refactor: extract reusable ModalOverlay component"
```

---

### Task 18: Extract Reusable Toggle Component

**Files:**
- Create: `packages/web/src/components/Toggle.tsx`
- Modify: `packages/web/src/routes/_app/admin/users.tsx`
- Modify: `packages/web/src/routes/_app/admin/blacklist.tsx`

**Why:** The toggle switch pattern (a rounded track with a sliding dot) is duplicated in users.tsx (admin toggle) and blacklist.tsx (genre toggle) with identical markup. Extract it.

**Step 1: Create Toggle component**

```tsx
interface ToggleProps {
  checked: boolean;
  onChange: () => void;
  disabled?: boolean;
  label: string;
}

export function Toggle({ checked, onChange, disabled = false, label }: ToggleProps): JSX.Element {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={onChange}
      className={`
        relative inline-flex h-5.5 w-10 shrink-0 items-center rounded-full
        transition-colors duration-200 cursor-pointer
        disabled:cursor-not-allowed disabled:opacity-50
        ${checked ? "bg-green-accent" : "bg-toggle-inactive"}
      `}
    >
      <span
        className={`
          inline-block h-4.5 w-4.5 rounded-full bg-white
          transition-transform duration-200
          ${checked ? "translate-x-[18px]" : "translate-x-0.5"}
        `}
      />
    </button>
  );
}
```

**Step 2: Replace toggle markup in users.tsx**

**Step 3: Replace toggle markup in blacklist.tsx**

**Step 4: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`

**Step 5: Commit**

```bash
git add packages/web/src/components/Toggle.tsx packages/web/src/routes/_app/admin/users.tsx packages/web/src/routes/_app/admin/blacklist.tsx
git commit -m "refactor: extract reusable Toggle component"
```

---

## Phase 7: Final Polish & Validation

### Task 19: Visual QA & Edge Case Fixes

**Files:**
- Modify: Various files as issues are found

**Why:** After all responsive and token changes, we need to verify nothing broke visually. Check edge cases: empty states, long text, loading states, error states.

**Step 1: Start dev server**

Run: `pnpm dev`

**Step 2: Test all pages at key breakpoints**

Test at: 375px (mobile), 768px (tablet), 1024px (laptop), 1440px (desktop)

Check for:
- [ ] No horizontal overflow on any page
- [ ] Sidebar collapses/expands correctly
- [ ] All grids reflow properly
- [ ] All modals are centered and not clipped
- [ ] Touch targets are at least 44px on mobile
- [ ] All text is readable (min 16px body on mobile)
- [ ] No content hidden behind fixed elements

**Step 3: Fix any issues found**

Document and fix each issue as a mini-step.

**Step 4: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`

**Step 5: Final commit**

```bash
git add .
git commit -m "fix: visual QA fixes for responsive layout"
```

---

### Task 20: Final Validation Checklist

Run through the complete UI/UX Pro Max pre-delivery checklist:

**Visual Quality:**
- [ ] No emojis used as icons (use Lucide React SVG)
- [ ] All icons from Lucide React (consistent set)
- [ ] Hover states don't cause layout shift
- [ ] All custom colors use design token classes

**Interaction:**
- [ ] All clickable elements have `cursor-pointer`
- [ ] Hover states provide clear visual feedback
- [ ] Transitions are smooth (150-300ms with `duration-200`)
- [ ] Focus states visible for keyboard navigation

**Accessibility:**
- [ ] All modals have `role="dialog"` and `aria-modal="true"`
- [ ] All icon-only buttons have `aria-label`
- [ ] `prefers-reduced-motion` respected
- [ ] Semantic HTML throughout (`<nav>`, `<main>`, `<aside>`, `<button>`)

**Responsive:**
- [ ] Works at 375px (mobile)
- [ ] Works at 768px (tablet)
- [ ] Works at 1024px (laptop)
- [ ] Works at 1440px (desktop)
- [ ] No horizontal scroll on mobile
- [ ] h-dvh used instead of h-screen

**Layout:**
- [ ] Sidebar collapsible on mobile
- [ ] All fixed-width panels responsive
- [ ] All grids mobile-first
- [ ] Touch targets >= 44px on mobile

Run final checks:
```bash
pnpm -r typecheck && pnpm lint
```

Final commit if any remaining fixes:
```bash
git add .
git commit -m "chore: final validation pass for UI optimization"
```

---

## Summary

| Phase | Tasks | Focus |
|-------|-------|-------|
| Phase 1 | 1-2 | Design tokens & color standardization |
| Phase 2 | 3-4 | Responsive core shell (sidebar + login) |
| Phase 3 | 5-11 | Responsive pages (dashboard, voting, playlist, history, leaderboard, add, admin) |
| Phase 4 | 12-14 | Accessibility, cursor-pointer, hover/transition polish |
| Phase 5 | 15-16 | Typography standardization & loading skeletons |
| Phase 6 | 17-18 | Component extraction (ModalOverlay, Toggle) |
| Phase 7 | 19-20 | Visual QA & final validation |

**Total: 20 tasks, ~40 files modified, 2 new components created**
