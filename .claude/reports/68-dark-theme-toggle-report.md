# Dark Theme Toggle Implementation Report

## Tasks Completed

### Task 1: Add dark theme CSS tokens to `app.css`
- Added `[data-theme="dark"]` block after the `@theme {}` block in `packages/web/src/styles/app.css`
- All color, shadow, and overlay tokens redefined for the warm dark terracotta palette
- Tokens automatically picked up by all existing Tailwind utility classes

### Task 2: Create `useTheme` hook
- Created `packages/web/src/hooks/useTheme.ts`
- Implements `getInitialTheme()` with localStorage → OS preference fallback
- `useEffect` applies `data-theme` attribute and persists to localStorage on change
- SSR-safe (`typeof window === "undefined"` guard)

### Task 3: Prevent flash-of-wrong-theme
- Added inline `<script>` as first child of `<head>` in `packages/web/src/routes/__root.tsx`
- Runs synchronously before paint: reads localStorage `theme` key, falls back to `prefers-color-scheme`
- `biome-ignore lint/security/noDangerouslySetInnerHtml` comment suppresses the intentional lint rule

### Task 4: Theme toggle button in `PageWrapper.tsx`
- Added `Moon`/`Sun` imports from `lucide-react`
- Added `useTheme` import and hook call in `SharedHeader`
- Added sun/moon toggle button as last item in stat badges row
- Button shows `Sun` (terracotta) in dark mode, `Moon` (muted) in light mode
- Proper `aria-label` for accessibility

### Task 5: Fix guided-demo CSS for dark mode
- Replaced all `rgba(29, 185, 84, ...)` green glow values → `rgba(218, 75, 44, ...)` terracotta
- Replaced `#1a2a1e` hardcoded dark green background → `var(--color-surface-elevated)`
- Updated gradient bar to use `var(--color-accent-primary)` + `#e07a5e` + `var(--color-accent-secondary)`
- Updated footer/progress border colors from green to terracotta rgba
- Updated primary button gradient and shadow to terracotta
- Changed `color: var(--color-page-bg)` → `color: var(--color-text-inverse)` for semantic correctness

### Task 6: Final verification
- `pnpm -r typecheck`: all packages pass with no errors
- `pnpm lint`: passes (auto-fixed a pre-existing formatting issue in `PlaylistQueueSection.tsx`)

## Files Created
- `packages/web/src/hooks/useTheme.ts`

## Files Modified
- `packages/web/src/styles/app.css` — added dark theme token block
- `packages/web/src/routes/__root.tsx` — added inline theme init script
- `packages/web/src/components/PageWrapper.tsx` — added toggle button and hook usage
- `packages/web/src/styles/guided-demo.css` — updated to terracotta palette

## Deviations from Plan
None. All tasks implemented exactly as specified.

## Design Fidelity Notes
No `.pen` design file referenced in the plan — implementation follows the token spec and layout description exactly as written.

## Known Issues / Follow-up
- Manual acceptance criteria (Task 6 Step 2) requires browser testing — not automated
- Scan for hardcoded `bg-white`/`text-white` classes in components may surface edge cases on manual QA
