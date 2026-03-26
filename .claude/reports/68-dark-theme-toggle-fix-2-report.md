# Fix Report: Add Theme Toggle to Login and Radio Screens

## Bug Description
The dark theme toggle button only existed in `PageWrapper.tsx` (authenticated dashboard pages). The login screen (`/login`) and radio listen screen (`/radio`) had no way to switch themes.

## Root Cause
Both `login.tsx` and `radio.tsx` are standalone pages that don't use `PageWrapper`, so they never rendered the theme toggle button.

## Fix Tasks Completed

### Task 1: Add theme toggle to login screen
- Added `Moon`, `Sun` imports from `lucide-react` and `useTheme` hook import
- Added `useTheme()` call in `LoginPage` component
- Added absolute-positioned toggle button (top-right, z-20) matching PageWrapper style: 32px rounded-full circle with Sun/Moon icon
- Reordered imports to satisfy Biome's `organizeImports` rule

### Task 2: Add theme toggle to radio screen
- Added `Moon`, `Sun` imports from `lucide-react` and `useTheme` hook import
- Added `useTheme()` call in `RadioPage` component
- Added absolute-positioned toggle button (top-right of the card container) matching PageWrapper style

## Design Fidelity Notes
Toggle button matches existing pattern from `PageWrapper.tsx:167-178`:
- 32px (`h-8 w-8`) rounded-full button
- `bg-surface` background with `shadow-2xs`
- `hover:bg-surface-hover` transition
- Dark mode: `Sun` icon in `text-accent-primary`
- Light mode: `Moon` icon in `text-text-secondary`
- Proper `aria-label` for accessibility

## Files Modified
- `packages/web/src/routes/login.tsx` — added theme toggle button + imports
- `packages/web/src/routes/radio.tsx` — added theme toggle button + imports

## Verification Results
- `pnpm -r typecheck`: all packages pass
- `pnpm -r lint`: all packages pass (fixed import ordering)

## Remaining Issues
None.
