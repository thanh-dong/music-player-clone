# Lucky Skip UI — Fix Report

**Fix plan:** `.claude/plan/23-lucky-skip-ui-fix.md`
**Original report:** `.claude/reports/23-lucky-skip-ui-report.md`
**Date:** 2026-02-27

---

## Bug Description

Two code quality violations identified during post-implementation review:

1. **`SkipModal.tsx` — hardcoded hex `#444444` on Cancel button hover** — raw hex not in the design token set, violates Shared Constants / design token rule
2. **`LuckySkipButton.tsx` — hardcoded `"1"` in button label** — `WEEKLY_SKIP_LIMIT = 1` exists in `@music-player/shared` and should be used

---

## Root Cause

**Issue 1:** A prior fix replaced `hover:bg-border` (semantically wrong — border is a divider, not a surface) with `hover:bg-[#444444]`. While fixing the semantic error, the replacement used a raw hex instead of the correct design token `surface-hover` (`#333333`). Additionally, the rest state was `bg-surface-hover` (`#333333`) when it should have been `bg-surface-elevated` (`#282828`) — the Cancel button should visually sit "on" the modal surface, stepping up to `surface-hover` on interaction.

**Issue 2:** The button label embedded the literal `"1"` rather than referencing `WEEKLY_SKIP_LIMIT` from `@music-player/shared`. The constant already exists at `packages/shared/src/constants.ts:58`.

---

## Fix Tasks Completed

### Task 1: `SkipModal.tsx` — Cancel button tokens

**File:** `packages/web/src/components/SkipModal.tsx:28`

| | Before | After |
|---|---|---|
| Rest state | `bg-surface-hover` | `bg-surface-elevated` |
| Hover state | `hover:bg-[#444444]` | `hover:bg-surface-hover` |

The button now uses the correct token-based progression: `surface-elevated` (#282828) at rest → `surface-hover` (#333333) on hover. Consistent with how `NpVoteButton` uses the same pair.

### Task 2: `LuckySkipButton.tsx` — Use `WEEKLY_SKIP_LIMIT` constant

**File:** `packages/web/src/components/LuckySkipButton.tsx`

Added import:
```typescript
import { WEEKLY_SKIP_LIMIT } from "@music-player/shared";
```

Changed label from:
```
⚡ Lucky Skip (1 remaining this week)
```
to:
```
⚡ Lucky Skip ({WEEKLY_SKIP_LIMIT} remaining this week)
```

---

## Design Fidelity Notes

**Design file:** `designs/screen-1-dashboard.pen`

The Lucky Skip button is not present in the design (new feature). Token alignment is now correct:

| Element | Token | Value |
|---|---|---|
| Cancel button (rest) | `bg-surface-elevated` | `#282828` |
| Cancel button (hover) | `bg-surface-hover` | `#333333` |
| Skip Song button | `bg-orange-accent` | `#FF6B35` |
| Modal background | `bg-surface-elevated` | `#282828` |
| Modal overlay | `rgba(0,0,0,0.7)` | — |

No raw hex values remain in either component.

---

## Files Modified

| File | Change |
|---|---|
| `packages/web/src/components/SkipModal.tsx` | Fixed Cancel button: `bg-surface-elevated` rest, `hover:bg-surface-hover` hover (removed `#444444`) |
| `packages/web/src/components/LuckySkipButton.tsx` | Import `WEEKLY_SKIP_LIMIT`; use constant in button label |

---

## Verification Results

- **`pnpm -r typecheck`** — Pre-existing error in `history.tsx` (`SnapshotPanelPending` undefined, unrelated to lucky-skip); lucky-skip files have no type errors
- **`pnpm lint`** — Clean: 88 files checked, no fixes applied

---

## Remaining Issues

- Pre-existing typecheck failure in `packages/web/src/routes/_app/history.tsx:36` — `SnapshotPanelPending` is referenced but not defined. This is unrelated to the lucky-skip feature and was present before these fixes.
