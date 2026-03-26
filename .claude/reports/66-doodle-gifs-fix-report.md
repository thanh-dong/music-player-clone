# Fix Report: Replace Login Background with Coffee Bean Doodle

## Bug Description
Replace the static `login-bg.png` background image in the login page left panel with a funny animated doodle - a hand-drawn style coffee bean character holding a coffee cup, matching the reference image provided.

## Root Cause
The login page left panel was using a static PNG background image which lacked the playful animated personality that the doodle system provides elsewhere in the app. The reference image showed a charming hand-drawn coffee bean character with arms, legs, holding a steaming coffee cup - perfect for the "coffee break while listening to music" vibe.

## Fix Tasks Completed

### Task 1: Create CoffeeBeanDoodle Component
**File:** `packages/web/src/components/doodles/CoffeeBeanDoodle.tsx`

Created an SVG-based animated doodle component featuring:
- Coffee bean shaped body with characteristic center line
- Simple stick limbs (arms and legs) with oval feet
- Coffee cup in left hand with handle and rim detail
- Content facial expression (closed eyes, gentle smile)
- Three animated steam particles rising from the cup
- Hand-drawn sketch style with terracotta accent colors
- CSS breathing animation for subtle life-like movement

### Task 2: Update Doodles Index Export
**File:** `packages/web/src/components/doodles/index.ts`

Added export for the new `CoffeeBeanDoodle` component.

### Task 3: Update Login Page Left Panel
**File:** `packages/web/src/routes/login.tsx`

Changes made:
- Removed `backgroundImage: "url('/images/login-bg.png')"` and related background styles
- Added a warm gradient background (`bg-gradient-to-br from-accent-soft/50 via-page-bg to-accent-soft/30`)
- Centered the `CoffeeBeanDoodle` component in the left panel with `h-64 w-64` sizing
- Preserved the floating music notes as additional decoration
- Maintained the gradient overlay and brand content at the bottom

### Task 4: Add CSS Animations
**File:** `packages/web/src/styles/app.css`

Added new animations:
- `animate-breathe` - Subtle 4s breathing animation (scale + translateY)
- `animate-steam-1`, `animate-steam-2`, `animate-steam-3` - Staggered steam rising animations with fade
- Updated reduced motion media query to disable new animations

## Design Fidelity Notes

The implementation matches the design system:
- Uses terracotta accent colors (`text-accent-primary`, `text-accent-secondary`)
- Follows warm minimalism aesthetic with subtle animations
- Maintains accessibility with `aria-hidden="true"` and reduced motion support
- Coffee bean character has the same hand-drawn feel as the reference image
- Steam animations add playful motion without being distracting

## Files Modified

### New Files (1)
- `packages/web/src/components/doodles/CoffeeBeanDoodle.tsx`

### Modified Files (3)
- `packages/web/src/components/doodles/index.ts` - Added CoffeeBeanDoodle export
- `packages/web/src/styles/app.css` - Added breathe and steam animations
- `packages/web/src/routes/login.tsx` - Replaced background image with doodle

## Verification Results

- **TypeScript type checking:** Passes (all packages)
- **Lint checks:** Passes (web package - 116 files checked)
- **Pre-existing issues:** 2 info-level lint issues in server test files (unrelated to this fix)

## Visual Result

The login page left panel now displays:
1. A large, centered coffee bean character doodle with breathing animation
2. Rising steam particles from the coffee cup (staggered animations)
3. Floating music notes in the background (preserved from before)
4. Warm terracotta-tinted gradient background
5. Brand content (silentium.fm logo and tagline) at the bottom

The doodle creates a welcoming, playful atmosphere that matches the "Your office jukebox" tagline - suggesting a cozy coffee break while enjoying music with colleagues.
