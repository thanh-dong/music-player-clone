# Fix Plan: Dashboard Mobile Scrolling Issues

**Feature:** Dashboard (`screen-1-dashboard.pen`, route `/`)
**Bug:** Dashboard and content panels are clipped / cannot scroll on mobile view
**Date:** 2026-03-02

---

## Bug Description

On mobile screens (< `lg` / 1024px), the dashboard page content clips instead of scrolling. Two areas are affected:

1. The wrapper div around `NowPlayingPanel` + `UpNextPanel` uses `flex-1 overflow-hidden` without a fixed height — on mobile (vertical stacking), this clips both panels.
2. The `UpNextPanel` itself has `flex-1 overflow-hidden` — same clipping problem.

## Root Cause

The layout relies on the `<main>` in `_app.tsx` being the scroll container (`overflow-y-auto`). However, both the outer two-panel wrapper and the `UpNextPanel` apply `flex-1 overflow-hidden`, which forces their height to match available flex space **and hides anything that overflows**. On desktop this works because `lg:flex-row` constrains each panel to a fixed height within a horizontal row. On mobile (vertical stacking), there is no stable height anchor, so the panels clip content.

**Correct behavior:** On mobile, panels should expand to their natural height and the page should scroll vertically (via the `<main>` scroll container in `_app.tsx`).

## Design Reference

- Design file: `designs/screen-1-dashboard.pen`
- Pencil unavailable at plan time; design intent is: stacked NowPlaying + UpNext on mobile, each panel full-width and naturally sized, page-level scroll

---

## Fix Tasks

### Task 1 — Remove `flex-1 overflow-hidden` from the two-panel wrapper on mobile

**File:** `packages/web/src/routes/_app/index.tsx`

**Current (line 202):**
```tsx
<div className="flex flex-1 flex-col gap-4 overflow-hidden lg:flex-row lg:gap-6">
```

**Change to:**
```tsx
<div className="flex flex-col gap-4 lg:flex-1 lg:flex-row lg:gap-6 lg:overflow-hidden">
```

**Why:**
- Remove `flex-1` and `overflow-hidden` from the mobile layout (no responsive prefix)
- Add `lg:flex-1` and `lg:overflow-hidden` so desktop behavior is preserved exactly
- On mobile the wrapper becomes a plain block-level flex column that grows with content

---

### Task 2 — Remove `overflow-hidden` from `UpNextPanel` on mobile

**File:** `packages/web/src/routes/_app/index.tsx`

**Current (line 421):**
```tsx
<div className="flex flex-1 flex-col gap-3 overflow-hidden rounded-xl bg-surface p-6">
```

**Change to:**
```tsx
<div className="flex flex-col gap-3 rounded-xl bg-surface p-6 lg:flex-1 lg:overflow-hidden">
```

**Why:**
- Same fix pattern: move `flex-1` and `overflow-hidden` behind `lg:` prefix
- On mobile the panel grows naturally to fit its song list
- On desktop (`lg`) the panel still fills remaining horizontal space and clips overflow for the internal scroll

---

## Verification Steps

1. **Mobile (< 1024px):** Load `/` and confirm both NowPlayingPanel and UpNextPanel are fully visible and the page scrolls vertically without any clipping.
2. **Desktop (≥ 1024px):** Confirm the two-panel row still has a horizontal layout with NowPlaying on the left (fixed width) and UpNext on the right (flex fill).
3. Run `pnpm -r typecheck` — expect PASS.
4. Run `pnpm -r lint` — expect PASS.
