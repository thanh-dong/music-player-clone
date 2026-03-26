# Fix Flagged Song Comments Obscured by Broadcast Controls

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** Add bottom padding to the flagged songs page so expanded flag comments are never hidden behind the fixed `AdminBroadcastControls` overlay.

**Architecture:** The `AdminBroadcastControls` component is `fixed bottom-[80px]` with ~44px height, totalling ~124px from the viewport bottom. Adding `pb-32` (128px) to the page's content wrapper ensures the last card always scrolls clear of the overlay. No component changes, no state changes — pure Tailwind utility class addition.

**Tech Stack:** Tailwind CSS v4, React 19, TanStack Start

---

### Task 1: Add bottom padding to the flagged page content wrapper

**Files:**
- Modify: `packages/web/src/routes/_app/admin/flagged.tsx:164`

**Step 1: Apply the fix**

In `packages/web/src/routes/_app/admin/flagged.tsx`, find the outer content wrapper div at line 164:

```tsx
// Before
<div className="flex flex-col gap-4 overflow-hidden">
```

Change it to:

```tsx
// After
<div className="flex flex-col gap-4 overflow-hidden pb-32">
```

That's the only change needed. `pb-32` = 128px bottom padding, which clears the combined height of the NowPlayingBar (80px) + AdminBroadcastControls (~44px) with a small buffer.

**Step 2: Type-check and lint**

```bash
pnpm -r typecheck && pnpm lint
```

Expected: No errors.

**Step 3: Manual verification**

1. Start dev servers: `pnpm dev`
2. Log in as admin, navigate to `/admin/flagged`
3. Ensure a flagged song exists with a comment
4. While a song is playing (broadcast controls visible), expand a flagged song near the bottom of the viewport via the "Flaggers" toggle
5. Confirm the flag comment text is fully visible and not obscured by Pause/Next/Stop controls
6. Scroll to bottom of page — verify there is adequate spacing below the last card

**Step 4: Commit**

```bash
git add packages/web/src/routes/_app/admin/flagged.tsx
git commit -m "fix(web): add bottom padding to flagged page so comments clear broadcast controls overlay"
```
