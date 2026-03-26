# Scrollbar Polish Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** Replace browser-default scrollbars with a styled, minimal scrollbar that matches the dark Spotify-inspired design system on desktop.

**Architecture:** All scrollbar styles live in `app.css` as `@layer base` CSS rules targeting `::-webkit-scrollbar` pseudo-elements and a `scrollbar-color` / `scrollbar-width` rule for Firefox. No new components, no JS, no Tailwind plugin. A single `scrollbar-thin` utility class is exposed so individual scroll containers can opt in or out cleanly.

**Tech Stack:** Tailwind v4 CSS (`app.css`), CSS `@layer base`, `::-webkit-scrollbar` (Chrome/Safari/Edge), `scrollbar-color` + `scrollbar-width` (Firefox/standard), design tokens from `@theme`.

---

## Background

The app has no custom scrollbar styling at all. All scrollable areas use the browser default (a wide, grey/white scrollbar that clashes with the dark `#121212` background). The goal is a narrow, semi-transparent thumb on a transparent track — subtle but visible — consistent with Spotify-style dark apps.

### Scrollable containers in the codebase

| Area | File | Direction |
|------|------|-----------|
| Main page content | `_app.tsx` line 37 | `overflow-y-auto` (vertical) |
| Voting filter bar | `voting.tsx` line 161 | `overflow-x-auto` (horizontal) |
| Playlist table | `playlist.tsx` lines 71, 75 | `overflow-x-auto` + `overflow-y-auto` |
| History dates | `history.tsx` lines 70 | `overflow-x-auto` / `overflow-y-auto` |
| History songs | `history.tsx` line 135 | `overflow-y-auto` |
| Leaderboard periods | `leaderboard.tsx` line 99 | `overflow-x-auto` |
| Leaderboard rankings | `leaderboard.tsx` line 125 | `overflow-y-auto` |
| Users list | `users.tsx` line 154 | `overflow-y-auto` |
| Blacklist songs | `blacklist.tsx` line 403 | `overflow-y-auto` |
| Blacklist genres | `blacklist.tsx` line 465 | `overflow-y-auto` |
| Flagged songs | `flagged.tsx` line 474 | `overflow-y-auto` |
| Admin nav | `AdminNav.tsx` line 18 | `overflow-x-auto` |

### Design tokens used

```
--color-page-bg:        #121212
--color-surface:        #1e1e1e
--color-surface-hover:  #333333
--color-text-muted:     #6a6a6a
```

The scrollbar thumb will use `--color-surface-hover` (`#333333`), track will be transparent. Hover state on thumb uses `--color-text-muted` (`#6a6a6a`).

---

## Task 1: Add global scrollbar styles to app.css

This is the only file that needs to change.

**Files:**
- Modify: `packages/web/src/styles/app.css`

### Step 1: Read the current file

Read `packages/web/src/styles/app.css` to confirm current content before editing (already shown above, but always re-read before editing).

### Step 2: Add scrollbar styles

Append the following block to `packages/web/src/styles/app.css`, after the existing `@layer utilities` block and before the `@media (prefers-reduced-motion)` block:

```css
/* ─── Scrollbar styling (desktop only) ─────────────────────────────────── */

/*
 * Firefox — standard CSS properties.
 * `scrollbar-width: thin` uses a narrow scrollbar.
 * `scrollbar-color` sets thumb color then track color.
 */
@media (pointer: fine) {
  * {
    scrollbar-width: thin;
    scrollbar-color: var(--color-surface-hover) transparent;
  }
}

/*
 * Chrome / Safari / Edge — ::-webkit-scrollbar pseudo-elements.
 * Scoped to `pointer: fine` (mouse/trackpad) so mobile stays untouched.
 */
@media (pointer: fine) {
  ::-webkit-scrollbar {
    width: 6px;
    height: 6px;
  }

  ::-webkit-scrollbar-track {
    background: transparent;
  }

  ::-webkit-scrollbar-thumb {
    background-color: var(--color-surface-hover);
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

**Why `@media (pointer: fine)`:**
- On touch devices (mobile/tablet), `pointer: coarse` — these rules won't apply, so mobile scrollbars remain as-is (they auto-hide anyway).
- On desktop with a mouse or trackpad, `pointer: fine` — rules apply and the styled scrollbar renders.
- This means we don't need to add any extra class to individual scroll containers.

**Why these values:**
- `width: 6px` / `height: 6px` — narrow enough to be unobtrusive but wide enough to grab.
- `border-radius: 9999px` — fully rounded pill-shaped thumb (Spotify-style).
- `background-color: var(--color-surface-hover)` = `#333333` — blends into the dark surface without disappearing.
- Thumb hover = `var(--color-text-muted)` = `#6a6a6a` — lightens slightly to confirm hover.
- Track = `transparent` — no visible track rail, cleaner look.

**Full resulting app.css after edit:**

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
  --color-overlay: rgba(0, 0, 0, 0.7);
  --color-toggle-inactive: #6a6a6a;
  --font-jakarta: "Plus Jakarta Sans", sans-serif;
}

@layer utilities {
  .focus-ring {
    @apply focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-accent focus-visible:ring-offset-2 focus-visible:ring-offset-page-bg;
  }
}

/* ─── Scrollbar styling (desktop only) ─────────────────────────────────── */

@media (pointer: fine) {
  * {
    scrollbar-width: thin;
    scrollbar-color: var(--color-surface-hover) transparent;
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
    background-color: var(--color-surface-hover);
    border-radius: 9999px;
  }

  ::-webkit-scrollbar-thumb:hover {
    background-color: var(--color-text-muted);
  }

  ::-webkit-scrollbar-corner {
    background: transparent;
  }
}

@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
  }
}
```

### Step 3: Type-check and lint

```bash
pnpm -r typecheck && pnpm lint
```

Expected: no errors. (CSS-only change, no TypeScript touched.)

### Step 4: Visual QA checklist

Start the dev server: `pnpm dev`

Check each scrollable area on desktop (Chrome or Safari):

| Area | How to trigger scroll | Expected |
|------|----------------------|----------|
| Main page | Add many songs so content overflows | 6px pill thumb, `#333333`, no track rail |
| Voting filter bar | Many genre filters visible | Thin horizontal scrollbar same style |
| Playlist | Songs fill table | Vertical scrollbar styled |
| History date list | Multiple sessions | Horizontal scrollbar styled |
| Leaderboard rankings | Many members | Vertical scrollbar styled |
| Blacklist panels | Many blocked songs/genres | Vertical scrollbars styled |
| Admin users | Many users | Vertical scrollbar styled |

Also verify on mobile (or Chrome DevTools mobile emulation): scrollbars should be invisible / default (auto-hiding native scrollbars).

### Step 5: Commit

```bash
git add packages/web/src/styles/app.css
git commit -m "style: add minimal dark scrollbar styling for desktop"
```

---

## No other files need to change

- No TSX files change — styling is global via CSS.
- No new components, utilities, or constants.
- No server changes.
- No shared package changes.

---

## Known limitations

- **Firefox thin scrollbar**: Firefox doesn't support `::-webkit-scrollbar-thumb:hover`, so hover lightening won't apply there. The `scrollbar-width: thin` + `scrollbar-color` still gives the correct appearance.
- **Safari on iOS**: `pointer: fine` guard prevents any change on touch devices.
- **Overlay scrollbars** (macOS "show scrollbars: when scrolling"): When macOS is set to show scrollbars only on scroll, styled scrollbars may appear briefly. This is expected and correct.
