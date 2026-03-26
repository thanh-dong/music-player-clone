# Fix Plan: Confirmation Modals Display Error

## Bug Description
Confirmation modals (SkipModal, FlagModal, DangerConfirmModal, etc.) have a display error — they appear partially visible at the bottom of the viewport instead of being centered on screen. The modal content is visible but positioned incorrectly.

## Root Cause
The `ModalOverlay` component uses `z-50` (`fixed inset-0 z-50 flex items-center justify-center`). The `NowPlayingBar` also uses `z-50` for both desktop (`fixed bottom-0 left-0 right-0 z-50`) and mobile variants.

Since both share the same z-index (`z-50`), and the NowPlayingBar is rendered **after** `ModalOverlay` in the DOM (in the `_app.tsx` layout), the NowPlayingBar can visually overlap the modal when they share the same stacking level. Additionally, the `flex items-center justify-center` centering of ModalOverlay may not fully account for the fixed bar height at the bottom.

The NowPlayingBar fullscreen player uses `z-[60]` — modals should at minimum use `z-[60]` to be above the bar. Using `z-60` (or Tailwind `z-60` if defined) ensures modals always appear above the NowPlayingBar.

## Design Reference
- No `.pen` design file — this is a z-index/layout bug fix
- Expected behavior: modals must be visually centered on the full viewport and appear above the NowPlayingBar

## Fix Tasks

### Task 1: Increase ModalOverlay z-index from `z-50` to `z-60`

**File**: `packages/web/src/components/ModalOverlay.tsx`

**Change**: Update the overlay `div` className from `z-50` to `z-60`

**Before**:
```tsx
className="fixed inset-0 z-50 flex items-center justify-center bg-overlay"
```

**After**:
```tsx
className="fixed inset-0 z-60 flex items-center justify-center bg-overlay"
```

**Why**: `z-60` ensures the modal overlay appears above the NowPlayingBar (`z-50`) and its mobile variant (`z-50`). The NowPlayingBar fullscreen also uses `z-[60]` — but the `z-[60]` fullscreen only appears when explicitly opened; modals appearing on top of the fullscreen player is acceptable and expected behavior (the fullscreen player slides away when not in use, and if a modal is triggered while fullscreen is open, it should appear above).

**Expected result**: All modals (SkipModal, FlagModal, UnflagModal, DangerConfirmModal, SwitchSongConfirmModal, ReplayConfirmModal, BlockSongModal) will render correctly centered above the NowPlayingBar.

## Verification Steps
1. Open the app
2. Click "Lucky Skip" button in NowPlayingBar → modal should appear centered on screen above the bar
3. Click the flag button on a song → FlagModal should appear centered
4. Try removing a song → DangerConfirmModal should appear centered
5. Run `pnpm -r typecheck` — no errors
6. Run `pnpm -r lint` — no errors
