# Fix: Add Theme Toggle to Login and Radio Screens

## Bug Description
The dark theme toggle button only exists in `PageWrapper.tsx` (authenticated pages). The login screen (`/login`) and radio listen screen (`/radio`) don't have a toggle, so users can't switch themes on those screens.

## Root Cause
`login.tsx` and `radio.tsx` are standalone pages that don't use `PageWrapper`, so they never render the theme toggle button.

## Design Reference
- Existing toggle pattern: `PageWrapper.tsx:167-178` — 32px circle with Sun/Moon icon
- Hook: `useTheme.ts` — provides `{ theme, toggleTheme }`

## Fix Tasks

### Task 1: Add theme toggle to login screen
**File:** `packages/web/src/routes/login.tsx`
**Changes:**
- Import `Moon`, `Sun` from `lucide-react` and `useTheme` from hooks
- Add toggle button in the top-right corner of the `LoginPage` wrapper (absolute positioned, z-20)
- Match the existing toggle style: 32px rounded-full, bg-surface, shadow-2xs, hover:bg-surface-hover

### Task 2: Add theme toggle to radio screen
**File:** `packages/web/src/routes/radio.tsx`
**Changes:**
- Import `Moon`, `Sun` from `lucide-react` and `useTheme` from hooks
- Add toggle button in the top-right corner inside the z-10 card container
- Match the existing toggle style from PageWrapper

## Verification Steps
1. `pnpm -r typecheck` — no type errors
2. `pnpm -r lint` — no lint errors
