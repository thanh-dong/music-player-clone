# Task 54 — Fix Flagged Song Comments Obscured by Broadcast Controls

**Phase:** 6 — Polish / Bug Fixes
**Depends on:** —
**Branch:** `fix/54-flagged-broadcast-controls-overlap`

---

## Goal

When an admin expands a flagged song's details on the `/admin/flagged` page, the `FlaggerList` (flag comments) can be obscured by the `AdminBroadcastControls` overlay (`fixed bottom-[80px] left-1/2 z-50`). Add bottom padding to the flagged page content so the last expanded card always scrolls clear of the fixed broadcast controls bar.

---

## Root Cause

`AdminBroadcastControls` renders as a `fixed` element centered horizontally at `bottom-[80px]`. It sits above the `NowPlayingBar` (80px tall) and occupies roughly 44px of height itself. The `FlaggerList` renders as normal in-flow content. When expanded near the bottom of the viewport the fixed overlay covers the comment text.

---

## Fix

Add `pb-32` (or equivalent ~128px) to the scrollable content container in the flagged page so the last song card has enough clearance from the bottom of the viewport.

**File to change:** `packages/web/src/routes/_app/admin/flagged.tsx`

Change the outer content wrapper div:
```tsx
// Before
<div className="flex flex-col gap-4 overflow-hidden">

// After
<div className="flex flex-col gap-4 overflow-hidden pb-32">
```

---

## Acceptance Criteria

- [ ] Flag a song with a comment
- [ ] Expand its details via the "Flaggers" toggle
- [ ] The flag comment text is fully visible and not obscured by the Pause/Next/Stop controls
- [ ] No visual regressions on the flagged page layout at various viewport heights
- [ ] No changes to `AdminBroadcastControls` or `FlaggerList` components
