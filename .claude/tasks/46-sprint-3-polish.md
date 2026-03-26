# Task 46 — Sprint 3 Polish

**Phase:** 6 — Polish & Stability
**Depends on:** 45 (fix-critical-issues)
**Branch:** `fix/46-sprint-3-polish`

---

## Goal

Fix all Sprint 3 issues in a single PR: modal accessibility (focus trap + focus/hover states), Socket.IO reconnection backoff, a full typography scale replacing all arbitrary `text-[Npx]` values, and a complete color token migration adding 4 new semantic tokens and replacing all non-design-system Tailwind colors.

---

## Section 1: Accessibility

### H11 — Modal Focus Trap (`ModalOverlay.tsx`)

- Install `focus-trap-react` in `@music-player/web`
- Wrap the inner content div in `ModalOverlay.tsx` with `<FocusTrap>` (active when modal is mounted)
- On mount: focus moves to first focusable element inside modal
- On unmount: focus returns to the triggering element
- All 5 modal consumers benefit automatically: `FlagModal`, `SkipModal`, `BlockSongModal`, `ReplayConfirmModal`, `UnflagModal`
- Add focus trap tests to `ModalOverlay.test.tsx`

### H12 — Button Hover/Focus States (`admin/blacklist.tsx` + touched files)

- Add `focus:outline-none focus:ring-2 focus:ring-green-accent focus:ring-offset-2 focus:ring-offset-page-bg` to all interactive elements lacking focus indicators
- Minimum scope: cancel button at `admin/blacklist.tsx:204`
- Extended scope: all buttons in files touched by this PR

---

## Section 2: Socket.IO Reconnection Backoff (`lib/socket.ts`)

Add explicit reconnection config to the `io()` call:

```ts
{
  reconnectionDelay: 1000,
  reconnectionDelayMax: 30000,
  reconnectionAttempts: 10,
  randomizationFactor: 0.5,
}
```

The existing `reconnect_failed` handler already handles the failure case. No further changes needed.

---

## Section 3: Typography Scale (`app.css` + ~26 files)

Add named tokens to the `@theme` block in `app.css`:

```css
--text-2xs: 0.5625rem;      /* 9px  */
--text-xs-tight: 0.625rem;  /* 10px */
--text-xs-plus: 0.6875rem;  /* 11px */
--text-sm-tight: 0.75rem;   /* 12px */
--text-sm-plus: 0.8125rem;  /* 13px */
--text-xl-plus: 1.75rem;    /* 28px */
--text-2xl-plus: 2rem;      /* 32px */
```

Global find-replace across all files:
- `text-[9px]` → `text-2xs`
- `text-[10px]` → `text-xs-tight`
- `text-[11px]` → `text-xs-plus`
- `text-[12px]` → `text-sm-tight`
- `text-[13px]` → `text-sm-plus`
- `text-[28px]` → `text-xl-plus`
- `text-[32px]` → `text-2xl-plus`

Arbitrary width/height values (`w-[60px]`, `h-[72px]`, etc.) are structural layout values — leave them as-is.

---

## Section 4: Color Tokens (`app.css` + ~8 files)

Add 4 new tokens to `@theme`:

```css
--color-blue-accent: #4a9eff;
--color-amber-accent: #f5a623;
--color-rose-accent: #e05c77;
--color-sky-accent: #38bdf8;
```

Replace across ~8 files:

| Old | New | Files |
|-----|-----|-------|
| `red-500`, `red-400`, `red-300` | `red-accent` | `AdminBroadcastControls.tsx`, `settings.tsx`, `VolumeControl.tsx` |
| `blue-400`, `blue-300` | `blue-accent` | `settings.tsx` |
| `amber-500`, `amber-400` | `amber-accent` | `flagged.tsx`, `FlaggedSongRow.tsx`, `settings.tsx` |
| `rose-500`, `rose-400` | `rose-accent` | `PlaylistQueueRow.tsx`, `PlaylistQueueSection.tsx` |
| `sky-400` | `sky-accent` | `PlaylistQueueSection.tsx` |

Opacity modifiers (`red-500/20`) become `red-accent/20` — Tailwind v4 supports this natively.

Update `PlaylistQueueSection.test.tsx` line 245: `"bg-sky-400"` → `"bg-sky-accent"`.

---

## Acceptance Criteria

- [ ] `focus-trap-react` installed and working in `ModalOverlay.tsx`
- [ ] Keyboard users cannot tab outside an open modal
- [ ] Focus returns to trigger element when modal closes
- [ ] `ModalOverlay.test.tsx` has passing focus trap tests
- [ ] Cancel button in `admin/blacklist.tsx` has visible focus ring
- [ ] All buttons in touched files have `focus:ring-2` classes
- [ ] `lib/socket.ts` has explicit reconnection config (delay, max, attempts, jitter)
- [ ] All 7 arbitrary text sizes replaced with named tokens in `app.css`
- [ ] No `text-[Npx]` patterns remain in the codebase (except devtool if intentional)
- [ ] 4 new color tokens added to `app.css`
- [ ] No `red-500`, `red-400`, `blue-400`, `amber-500`, `amber-400`, `rose-500`, `rose-400`, `sky-400` remain in src files
- [ ] `pnpm -r typecheck` passes
- [ ] `pnpm lint` passes
- [ ] `pnpm test` passes
