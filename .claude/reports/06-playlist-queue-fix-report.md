# Fix Report: 06-playlist-queue — Overflow Scroll on Song List

**Fix plan:** `.claude/plan/06-playlist-queue-fix.md`
**Date:** 2026-02-26

---

## Bug Description

The playlist song list does not scroll when content overflows. The design specifies `clip: true` and `height: fill_container` on the `songsList` node (`SoyQf`), meaning the list should fill remaining vertical space and scroll independently while the header and table head remain fixed above.

## Root Cause

The song list container in `playlist.tsx` was a plain `flex flex-col gap-0.5` div with no height constraint or overflow behavior. It grew unbounded, pushing all overflow into the parent `<main>` scroller instead of scrolling within its own region.

## Fix Applied

### Task 1: Add overflow scroll to song list container

**File modified:** `packages/web/src/routes/_app/playlist.tsx` (lines 33, 36)

- Outer wrapper: changed `flex flex-col` → `flex min-h-0 flex-1 flex-col`
  - `flex-1` fills remaining vertical space
  - `min-h-0` allows the flex child to shrink below content size (required for nested overflow)
- Inner song list: changed `flex flex-col gap-0.5` → `flex flex-1 flex-col gap-0.5 overflow-y-auto`
  - `flex-1` fills remaining space after table head + divider
  - `overflow-y-auto` enables scrolling when content overflows

## Design Fidelity

| Design property | Design spec (node `SoyQf`) | Implementation | Match |
|---|---|---|---|
| `clip` | `true` | `overflow-y-auto` (clips + scrolls) | Yes |
| `height` | `fill_container` | `flex-1` (fills remaining space) | Yes |
| `gap` | `2` | `gap-0.5` (2px) | Yes |
| `layout` | `vertical` | `flex flex-col` | Yes |

The header and table head remain fixed above the scrollable region, matching the design intent.

## Verification

- `pnpm -r typecheck` — **passes** (all 3 packages)
- `pnpm -r lint` — **passes** (all 3 packages, zero warnings)

## Files Modified

| File | Change |
|---|---|
| `packages/web/src/routes/_app/playlist.tsx` | Added `min-h-0 flex-1` to table wrapper, `flex-1 overflow-y-auto` to song list |
