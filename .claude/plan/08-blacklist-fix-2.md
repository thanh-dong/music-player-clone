# Fix Plan: Blacklist Admin Page Mobile Scrolling Issues

**Feature:** Blacklist (`screen-6-blacklist.pen`, route `/admin/blacklist`)
**Bug:** Blacklist page panels are clipped / cannot scroll on mobile view
**Date:** 2026-03-02

---

## Bug Description

On mobile screens (< `lg` / 1024px), the blacklist admin page content clips instead of scrolling. Two areas are affected:

1. The two-panel wrapper (`flex-1 overflow-hidden`) clips both the Blocked Songs panel and the Blocked Genres panel when stacked vertically on mobile.
2. Both panels internally apply `overflow-hidden` on their outer container, making the inner `overflow-y-auto` scroll zones ineffective because the parent clips them.

## Root Cause

The layout pattern is identical to the dashboard bug:
- The two-panel wrapper on line 367 uses `flex-1 overflow-hidden` without `lg:` prefix
- The Blocked Songs panel on line 369 uses `flex-1 overflow-hidden`
- The Genre panel on line 414 uses `overflow-hidden`

On desktop (`lg:flex-row`), the horizontal layout gives each panel a stable height (bounded by the `h-dvh` app shell). On mobile (vertical stack), there is no bounded height — the panels clip content instead of expanding.

**Correct behavior:** On mobile, both panels should expand to their natural content height and the page (`<main>` with `overflow-y-auto` in `_app.tsx`) should scroll.

## Design Reference

- Design file: `designs/screen-6-blacklist.pen`
- Pencil unavailable at plan time; design intent is: stacked Blocked Songs + Blocked Genres panels on mobile, each full-width and naturally sized

---

## Fix Tasks

### Task 1 — Remove `flex-1 overflow-hidden` from the two-panel wrapper on mobile

**File:** `packages/web/src/routes/_app/admin/blacklist.tsx`

**Current (line 367):**
```tsx
<div className="flex flex-1 flex-col gap-6 overflow-hidden lg:flex-row">
```

**Change to:**
```tsx
<div className="flex flex-col gap-6 lg:flex-1 lg:flex-row lg:overflow-hidden">
```

**Why:**
- `flex-1` and `overflow-hidden` are only appropriate when the container has a bounded height (desktop only)
- Prefixing with `lg:` preserves the desktop behavior while letting mobile stack naturally

---

### Task 2 — Remove `overflow-hidden` from Blocked Songs panel on mobile

**File:** `packages/web/src/routes/_app/admin/blacklist.tsx`

**Current (line 369):**
```tsx
<div className="flex flex-1 flex-col gap-3 overflow-hidden rounded-xl bg-surface p-6">
```

**Change to:**
```tsx
<div className="flex flex-col gap-3 rounded-xl bg-surface p-6 lg:flex-1 lg:overflow-hidden">
```

**Why:**
- Same pattern: `flex-1 overflow-hidden` moved behind `lg:` so mobile can expand naturally

---

### Task 3 — Remove `overflow-hidden` from Genre panel on mobile

**File:** `packages/web/src/routes/_app/admin/blacklist.tsx`

**Current (line 414):**
```tsx
<div className="flex w-full shrink-0 flex-col gap-5 overflow-hidden rounded-xl bg-surface p-6 lg:w-[420px]">
```

**Change to:**
```tsx
<div className="flex w-full shrink-0 flex-col gap-5 rounded-xl bg-surface p-6 lg:w-[420px] lg:overflow-hidden">
```

**Why:**
- `overflow-hidden` is only needed on desktop to contain the internal `overflow-y-auto` genre list within the bounded row
- On mobile, removing it lets the genre list and allowed-genres chips render at full height

---

## Verification Steps

1. **Mobile (< 1024px):** Load `/admin/blacklist` and confirm both panels render fully without clipping; page scrolls vertically through AdminNav → header → Blocked Songs panel → Genre panel.
2. **Desktop (≥ 1024px):** Confirm horizontal two-panel layout is preserved with the genre panel at fixed width `420px` on the right.
3. Run `pnpm -r typecheck` — expect PASS.
4. Run `pnpm -r lint` — expect PASS.
