# Silentium Branding Rebrand - Shadow Fix Plan

## Bug Description
User reports they don't see shadows on the page. The design file shows elevated cards with subtle shadows (stat cards, now playing card, up next card), but the current implementation is missing these shadows.

## Root Cause

The CSS defines `--shadow-card` and `--shadow-item` as CSS custom properties in the `@theme` block, but:

1. Tailwind CSS v4's `@theme` directive requires specific syntax to create utility classes
2. The current shadow values (`--shadow-card`, `--shadow-item`) are defined as raw CSS variables but aren't mapped to Tailwind utilities
3. Components use `bg-surface` but don't apply any shadow classes

## Design Reference

From `designs/screen-1-dashboard.pen`:
- Stat cards: `cornerRadius:20`, `fill:"#fcf9f2"` (surface color) with subtle elevation
- Now Playing card: `cornerRadius:24`, `fill:"#fcf9f2"` with elevation
- Up Next card: `cornerRadius:24`, `fill:"#fcf9f2"` with elevation

The design uses subtle shadows on elevated surfaces to create depth hierarchy.

## Fix Tasks

### Task 1: Update Shadow Theme Tokens in app.css

**File:** `packages/web/src/styles/app.css`

**Changes:**
- Replace `--shadow-card` and `--shadow-item` with proper Tailwind v4 shadow theme syntax
- Add `--shadow-2xs` for very subtle elevation (stat cards)
- Add `--shadow-xs` for subtle elevation (cards)
- Keep the existing shadow values but use proper naming convention

**Before:**
```css
/* Shadows */
--shadow-card: 0 4px 20px rgba(218, 75, 44, 0.08);
--shadow-item: 0 2px 8px rgba(29, 29, 31, 0.05);
```

**After:**
```css
/* Shadows - Tailwind v4 theme syntax */
--shadow-2xs: 0 1px 2px 0 rgba(29, 29, 31, 0.03);
--shadow-xs: 0 2px 4px 0 rgba(29, 29, 31, 0.04);
--shadow-sm: 0 2px 8px rgba(29, 29, 31, 0.05);
--shadow-md: 0 4px 20px rgba(218, 75, 44, 0.06);
```

### Task 2: Add Shadow Classes to Elevated Components

**Files to update:**

1. **PageWrapper.tsx** - Stat cards in header
   - Add `shadow-xs` or `shadow-2xs` to the stat badge containers

2. **NowPlayingBar.tsx** - Desktop bar
   - Already has `backdrop-blur-sm` but could benefit from subtle shadow

3. **Dashboard/index.tsx** - Stat cards, Now Playing card, Up Next card
   - Add `shadow-xs` to stat cards
   - Add `shadow-sm` to main cards (Now Playing, Up Next)

Let me check the dashboard component first to see the exact structure.

## Verification Steps

1. Run typecheck: `pnpm -r typecheck`
2. Run lint: `pnpm -r lint`
3. Visual verification: Check that elevated cards have subtle shadows
