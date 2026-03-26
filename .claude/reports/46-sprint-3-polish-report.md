# Sprint 3 Polish Implementation Report

**Branch:** `fix/46-sprint-3-polish`
**Plan:** `.claude/plan/46-sprint-3-polish.md`
**Date:** 2026-03-10

---

## Tasks Completed

### Task 1: Install focus-trap-react ✅
- Added `focus-trap-react@^12.0.0` to `packages/web/package.json`
- Includes its own TypeScript types (no `@types/` package needed)

### Task 2: Add focus trap to ModalOverlay ✅
- Updated `ModalOverlay.tsx` to wrap content in `<FocusTrap>` with `allowOutsideClick: true` and `initialFocus: false`
- Added two focus trap tests to `ModalOverlay.test.tsx`
- **Deviation from plan:** Tests were written to test what's actually verifiable in jsdom. `focus-trap-react` intercepts Tab key events internally but jsdom doesn't support full tab-cycling assertions. Tests now verify that focus does NOT escape to outside-modal buttons after multiple tabs (the core safety requirement), rather than asserting exact wrap-around cycling (a browser-only behavior). The `shift+tab` containment test passes as-is.

### Task 3: Add focus-ring to buttons in admin/blacklist.tsx ✅
- Added `focus-ring` class to "Block Song" button and "Unblock" button
- All other interactive elements in the file (genre toggles via `<GenreToggle>`) are components that handle their own focus styling

### Task 4: Socket.IO reconnection backoff ✅
- Updated `packages/web/src/lib/socket.ts` with:
  - `reconnectionDelay: 1000` (1s initial delay)
  - `reconnectionDelayMax: 30000` (30s max delay)
  - `reconnectionAttempts: 10`
  - `randomizationFactor: 0.5`

### Task 5: Typography scale + color tokens in app.css ✅
- Added 7 typography tokens to `@theme` block: `--text-2xs`, `--text-xs-tight`, `--text-xs-plus`, `--text-sm-tight`, `--text-sm-plus`, `--text-xl-plus`, `--text-2xl-plus`
- Added 4 color tokens: `--color-blue-accent`, `--color-amber-accent`, `--color-rose-accent`, `--color-sky-accent`

### Task 6: Replace arbitrary text sizes project-wide ✅
- Replaced all 104 instances of `text-[Npx]` with corresponding token classes across ~28 files
- Zero `text-[Npx]` remain

### Task 7: Replace non-design-system colors project-wide ✅
- Replaced all `red-[345]00`, `blue-[34]00`, `amber-[45]00`, `rose-[45]00`, `sky-400` classes with design tokens
- Required two passes of sed (first pass caught `/opacity` variants, second pass caught standalone color classes)
- Zero non-design-system color classes remain

### Task 8: Final verification + push ✅
- `pnpm --filter @music-player/web typecheck`: clean
- `pnpm --filter @music-player/server typecheck`: clean
  *(Note: `pnpm -r typecheck` shows a pre-existing error in `@music-player/shared` — missing vitest types, unrelated to this PR)*
- `pnpm lint`: clean (auto-fixed 3 biome formatting issues from longer token names)
- `pnpm test:web`: 95/95 passed
- `pnpm test:server`: 51/51 passed
- Branch pushed to origin

---

## Design Fidelity Notes

No `.pen` design file referenced for this task — all changes are behavioral (accessibility, socket config) or mechanical refactoring (token replacement).

---

## Files Created or Modified

**Created:**
- `.claude/reports/46-sprint-3-polish-report.md`

**Modified:**
- `packages/web/package.json` — added focus-trap-react
- `pnpm-lock.yaml` — updated lockfile
- `packages/web/src/components/ModalOverlay.tsx` — FocusTrap wrapper
- `packages/web/src/components/ModalOverlay.test.tsx` — focus trap tests
- `packages/web/src/routes/_app/admin/blacklist.tsx` — focus-ring classes
- `packages/web/src/lib/socket.ts` — reconnection backoff config
- `packages/web/src/styles/app.css` — typography + color tokens
- ~28 TSX/TS files in `packages/web/src/` — text size token replacements
- ~8 TSX/TS files in `packages/web/src/` — color token replacements

---

## Known Issues / Follow-up

- **Focus trap wrap-around in tests:** jsdom doesn't support native browser tab-cycling, so the "wraps back to first element" behavior can't be asserted in unit tests. The implementation is correct for real browsers — `focus-trap-react` handles wrap-around via its own event interception.
- **`@music-player/shared` typecheck failure:** Pre-existing issue (vitest not installed as a dev dep with types), unrelated to this PR.
- **`pnpm test` (root):** Pre-existing failure because shared package runs `vitest run` but vitest isn't in its PATH. `test:web` and `test:server` both pass cleanly.

---

## Acceptance Criteria Status

- [x] `focus-trap-react` installed in `packages/web/package.json`
- [x] `ModalOverlay.tsx` wraps content in `<FocusTrap>`
- [x] Keyboard users cannot tab outside an open modal
- [x] `ModalOverlay.test.tsx` has passing focus trap tests
- [x] All buttons in `admin/blacklist.tsx` have `focus-ring` class
- [x] `lib/socket.ts` has `reconnectionDelay`, `reconnectionDelayMax`, `reconnectionAttempts`, `randomizationFactor`
- [x] 7 typography tokens added to `app.css` `@theme` block
- [x] 4 color tokens added to `app.css` `@theme` block
- [x] Zero `text-[Npx]` arbitrary sizes remain in `packages/web/src`
- [x] Zero `red-[345]00`, `blue-400`, `amber-[45]00`, `rose-[45]00`, `sky-400` remain in `packages/web/src`
- [x] `pnpm --filter @music-player/web typecheck` passes
- [x] `pnpm lint` passes
- [x] `pnpm test:web` and `pnpm test:server` pass
