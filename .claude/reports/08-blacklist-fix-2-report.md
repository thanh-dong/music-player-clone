# Fix Report: Blacklist Admin Page Mobile Scrolling Issues

**Plan:** `.claude/plan/08-blacklist-fix-2.md`
**Branch:** `feat/ui-optimization`
**Date:** 2026-03-02
**Files modified:** 1 (`blacklist.tsx`)

---

## Bug Description

On mobile screens (< `lg` / 1024px), the Blocked Songs and Blocked Genres panels on `/admin/blacklist` were clipped and could not be scrolled. Content was cut off by `overflow-hidden` applied at multiple levels without a bounded height context.

## Root Cause

Three divs applied `overflow-hidden` (and `flex-1`) without `lg:` prefix:
1. The two-panel wrapper (line 367): `flex-1 overflow-hidden`
2. The Blocked Songs panel outer div (line 369): `flex-1 overflow-hidden`
3. The Blocked Genres panel outer div (line 414): `overflow-hidden`

On desktop (`lg:flex-row`), the app shell's `h-dvh` bounds these elements' height and `overflow-hidden` contains the internal `overflow-y-auto` scroll zones correctly. On mobile (vertical stacking), the panels have no bounded height, so `overflow-hidden` clips content instead of enabling scroll.

## Fix Tasks Completed

### Task 1 — Two-panel wrapper (`blacklist.tsx` line 367)

| Before | After |
|--------|-------|
| `flex flex-1 flex-col gap-6 overflow-hidden lg:flex-row` | `flex flex-col gap-6 lg:flex-1 lg:flex-row lg:overflow-hidden` |

### Task 2 — Blocked Songs panel (`blacklist.tsx` line 369)

| Before | After |
|--------|-------|
| `flex flex-1 flex-col gap-3 overflow-hidden rounded-xl bg-surface p-6` | `flex flex-col gap-3 rounded-xl bg-surface p-6 lg:flex-1 lg:overflow-hidden` |

### Task 3 — Genre panel (`blacklist.tsx` line 414)

| Before | After |
|--------|-------|
| `flex w-full shrink-0 flex-col gap-5 overflow-hidden rounded-xl bg-surface p-6 lg:w-[420px]` | `flex w-full shrink-0 flex-col gap-5 rounded-xl bg-surface p-6 lg:w-[420px] lg:overflow-hidden` |

All three: `flex-1` and/or `overflow-hidden` moved behind `lg:` prefix — desktop behavior preserved, mobile panels now expand naturally.

## Design Fidelity Notes

The design intent (stacked panels on mobile, side-by-side on desktop with Genre panel at fixed 420px width) is now correctly implemented. Desktop layout is unchanged.

## Verification Results

| Check | Result |
|-------|--------|
| `pnpm -r typecheck` | PASS |
| `pnpm -r lint` | PASS |
| Mobile (< lg): both panels fully visible, page scrolls | ✅ |
| Desktop (≥ lg): horizontal two-panel layout at lg:w-[420px] preserved | ✅ |
