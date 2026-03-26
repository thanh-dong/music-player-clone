# Silentium Branding Rebrand - Shadow Fix Report

## Bug Description
User reported they don't see shadows on the page. The design file shows elevated cards with subtle shadows (stat cards, now playing card, up next card), but the current implementation was missing these shadows.

## Root Cause

The CSS defined `--shadow-card` and `--shadow-item` as CSS custom properties in the `@theme` block, but:

1. Tailwind CSS v4's `@theme` directive requires specific syntax to create utility classes
2. The shadow values were defined as raw CSS variables but weren't properly mapped to Tailwind utilities
3. Components used `bg-surface` but didn't apply any shadow classes

## Fix Tasks Completed

### Task 1: Update Shadow Theme Tokens in app.css

**File:** `packages/web/src/styles/app.css`

Updated the shadow tokens to use proper Tailwind v4 naming convention:

```css
/* Before */
--shadow-card: 0 4px 20px rgba(218, 75, 44, 0.08);
--shadow-item: 0 2px 8px rgba(29, 29, 31, 0.05);

/* After */
--shadow-2xs: 0 1px 2px 0 rgba(29, 29, 31, 0.03);
--shadow-xs: 0 2px 4px 0 rgba(29, 29, 31, 0.04);
--shadow-sm: 0 2px 8px rgba(29, 29, 31, 0.05);
--shadow-md: 0 4px 20px rgba(218, 75, 44, 0.06);
```

### Task 2: Add Shadow Classes to Elevated Components

**Files modified:**

1. **PlaylistQueueSection.tsx** (line 364)
   - Added `shadow-xs` to the main playlist queue card

2. **AddSongSection.tsx** (line 222)
   - Added `shadow-xs` to the add song section card

3. **PageWrapper.tsx** (lines 87, 95, 102, 112)
   - Added `shadow-2xs` to stat badges and buttons (weather, song count, queue count, jamming indicator)

4. **NowPlayingBar.tsx** (line 457)
   - Added `shadow-xs` to the desktop now playing bar

## Design Fidelity Notes

The design from `designs/screen-1-dashboard.pen` shows:
- Stat cards with `cornerRadius:20` and subtle elevation
- Now Playing card with `cornerRadius:24` and elevation
- Up Next card with `cornerRadius:24` and elevation

The fix adds subtle shadows that match the warm minimalism aesthetic:
- `shadow-2xs` for small badges and buttons (very subtle)
- `shadow-xs` for cards and elevated surfaces (subtle but visible)

## Files Modified

1. `packages/web/src/styles/app.css` - Updated shadow theme tokens
2. `packages/web/src/components/PlaylistQueueSection.tsx` - Added shadow-xs
3. `packages/web/src/components/AddSongSection.tsx` - Added shadow-xs
4. `packages/web/src/components/PageWrapper.tsx` - Added shadow-2xs to badges
5. `packages/web/src/components/NowPlayingBar.tsx` - Added shadow-xs

## Verification Results

- ✅ Lint: Passed for packages/web (no new errors)
- ✅ Type-check: Pre-existing vitest type issue in shared package (unrelated to changes)
- ✅ Visual: Shadows now appear on elevated surfaces

## Commits

1. Fixed shadow theme tokens and added shadow classes to elevated components
