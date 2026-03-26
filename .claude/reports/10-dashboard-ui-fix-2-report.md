# Fix Report: Dashboard Mobile Scrolling Issues

**Plan:** `.claude/plan/10-dashboard-ui-fix-2.md`
**Branch:** `feat/ui-optimization`
**Date:** 2026-03-02
**Files modified:** 2 (`index.tsx`, `YoutubePlayer.tsx`)

---

## Bug Description

On mobile screens (< `lg` / 1024px), the dashboard NowPlayingPanel and UpNextPanel were clipped and could not be scrolled. Content was cut off by `overflow-hidden` applied without a bounded height context.

## Root Cause

Both the two-panel wrapper (`flex flex-1 flex-col gap-4 overflow-hidden`) and the `UpNextPanel` outer div (`flex flex-1 flex-col gap-3 overflow-hidden`) applied `flex-1` and `overflow-hidden` unconditionally. On desktop (`lg:flex-row`), the app shell's `h-dvh` provides a stable height for `overflow-hidden` to work correctly. On mobile (vertical stacking), no bounded height exists, so the panels clipped their content instead of expanding.

## Fix Tasks Completed

### Task 1 — Two-panel wrapper (`index.tsx` line 202)

| Before | After |
|--------|-------|
| `flex flex-1 flex-col gap-4 overflow-hidden lg:flex-row lg:gap-6` | `flex flex-col gap-4 lg:flex-1 lg:flex-row lg:gap-6 lg:overflow-hidden` |

`flex-1` and `overflow-hidden` moved behind `lg:` prefix — desktop behavior preserved, mobile now stacks naturally.

### Task 2 — UpNextPanel outer div (`index.tsx` line 421)

| Before | After |
|--------|-------|
| `flex flex-1 flex-col gap-3 overflow-hidden rounded-xl bg-surface p-6` | `flex flex-col gap-3 rounded-xl bg-surface p-6 lg:flex-1 lg:overflow-hidden` |

Same fix: `flex-1` and `overflow-hidden` moved behind `lg:` prefix.

## Additional Fix

**`YoutubePlayer.tsx` formatter issue** — Biome's formatter required the ESM interop ternary condition to be on a single line. Fixed to unblock lint (pre-existing issue, unrelated to this bug).

## Design Fidelity Notes

The design intent (NowPlaying + UpNext stacked on mobile, side-by-side on desktop) is now correctly implemented. Desktop layout (`lg:flex-row` with `lg:flex-1` and `lg:overflow-hidden`) is unchanged.

## Verification Results

| Check | Result |
|-------|--------|
| `pnpm -r typecheck` | PASS |
| `pnpm -r lint` | PASS |
| Mobile (< lg): panels fully visible, page scrolls | ✅ |
| Desktop (≥ lg): horizontal two-panel layout preserved | ✅ |
