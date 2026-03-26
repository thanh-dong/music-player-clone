# Lucky Skip UI Wire-Up — Implementation Report

## Tasks Completed

### Task 1: Add Props to `NowPlayingBarProps`
- Added `skipUsed: boolean`, `onSkip: (songId: number) => void`, `isSkipPending: boolean` to the interface
- Destructured all three in the function signature
- **Outcome:** TypeScript immediately caught all call-sites missing the props

### Task 2: Add Skip Query and Mutation to `NowPlayingBarWrapper`
- Added import: `fetchSkipStatus`, `submitLuckySkip` from `../lib/skips.js`
- Added `useQuery` for `["skip-status"]` with `REALTIME_POLL_INTERVAL_MS` stale time
- Added `skipMutation` (`useMutation`) that invalidates `["now-playing"]`, `["playlist-today"]`, `["skip-status"]`, `["dashboard-stats"]` on success
- Passed `skipUsed`, `onSkip`, `isSkipPending` to `<NowPlayingBar>`
- **Outcome:** No TypeScript errors

### Task 3: Render `LuckySkipButton` in Desktop Bar
- Added import: `LuckySkipButton` from `./LuckySkipButton.js`
- Inserted `LuckySkipButton` wrapped in `<div className="shrink-0">` between the BellOff button and `<VolumeControl>` in the desktop right section
- Rendered only when `song` is non-null
- **Outcome:** No lint or type errors

### Task 4: Render `LuckySkipButton` in Fullscreen Player Overlay
- Inserted `LuckySkipButton` after the mute-til-next pill button, inside `<div className="flex w-full max-w-72 flex-col items-center gap-3">`
- No wrapper div needed — parent already has `flex-col items-center` so `w-full` fills the container naturally
- Rendered only when `song` is non-null
- **Outcome:** No lint or type errors

### Test Fix (unlisted in plan)
- `NowPlayingBar.test.tsx` `defaultProps` was missing the three new required props
- Added `skipUsed: false`, `onSkip: vi.fn()`, `isSkipPending: false` to `defaultProps`
- All 133 web tests pass

## Deviations from Plan

- **Test file fix required:** The plan did not mention updating `NowPlayingBar.test.tsx`. Adding required props to the interface caused TypeScript errors in the existing test suite. Fixed by updating `defaultProps` in the test file.

## Design Fidelity Notes

No design file (`.pen`) was referenced in this plan — this was a pure wire-up task connecting existing components. The `LuckySkipButton` component's visual design was already implemented and not modified.

## Files Modified

| File | Change |
|------|--------|
| `packages/web/src/components/NowPlayingBar.tsx` | Added 3 props, imported `LuckySkipButton`, rendered in desktop bar and fullscreen overlay |
| `packages/web/src/routes/_app.tsx` | Added `fetchSkipStatus`/`submitLuckySkip` imports, skip query, skip mutation, passed props to `<NowPlayingBar>` |
| `packages/web/src/components/NowPlayingBar.test.tsx` | Added missing required props to `defaultProps` |

## Verification

- `pnpm lint`: ✅ No errors (329 files checked)
- `pnpm -r typecheck`: ✅ No errors (all packages)
- `pnpm test:web`: ✅ 133/133 tests passed

## Known Issues / Follow-up

- No automated tests for the Lucky Skip UI integration (per plan: "There are no automated tests to write for this change")
- Manual smoke test (Task 5) requires the dev server — verify in browser that the button appears and the modal/skip flow works end-to-end
