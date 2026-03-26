# Lucky Skip UI — Fix Plan

**Feature:** lucky-skip-ui
**Bug description:** fix issues in report — two code quality violations found during review
**Date:** 2026-02-27

---

## Bug Description

Two code standards violations found during post-implementation review:

1. **`SkipModal.tsx` — hardcoded hex color `#444444`** on Cancel button hover state. The report documents this as a deliberate "fix" for an earlier semantic error (`hover:bg-border`), but `#444444` is not a design token. Violates the Shared Constants / magic numbers rule and design token consistency.

2. **`LuckySkipButton.tsx` — hardcoded `"1"` in button label**. The label `"⚡ Lucky Skip (1 remaining this week)"` hardcodes the weekly skip limit. `WEEKLY_SKIP_LIMIT = 1` already exists in `packages/shared/src/constants.ts` and should be used. Violates the Shared Constants rule.

---

## Root Cause

### Issue 1: `hover:bg-[#444444]` in `SkipModal.tsx`
The Cancel button hover was fixed from `hover:bg-border` (semantically wrong — border token as background) but replaced with a raw hex value `#444444` instead of a design token. The correct token is `surface-hover` (`#333333`). Note: `#444444` is slightly lighter than `surface-hover`, which was intentional as a "brighter hover" but that's not a valid reason to bypass the token system — `surface-hover` is the correct hover surface token.

**File:** `packages/web/src/components/SkipModal.tsx:28`

### Issue 2: Magic number `"1"` in `LuckySkipButton.tsx`
The button text embeds the literal number 1 as a string. `WEEKLY_SKIP_LIMIT` is exported from `@music-player/shared` and equals `1`. The button label should derive from this constant so it stays correct if the limit ever changes.

**File:** `packages/web/src/components/LuckySkipButton.tsx:45`

---

## Design Reference

**Design file:** `designs/screen-1-dashboard.pen`

| Token | Value | Relevant To |
|---|---|---|
| `surface-hover` | `#333333` | Cancel button hover background |
| `border` | `#333333` | (same value — confirms surface-hover is the right token for hover, not border) |
| `surface-elevated` | `#282828` | Cancel button rest background |
| `text-primary` | `#FFFFFF` | Cancel button text |

**Note:** `surface-hover` and `border` both equal `#333333` in the design system. The Cancel button's rest state is `bg-surface-elevated` (`#282828`); its hover should be `hover:bg-surface-hover` (`#333333`) — a clear, token-based step up.

---

## Fix Tasks

### Task 1: Fix `hover:bg-[#444444]` → `hover:bg-surface-hover` in `SkipModal.tsx`

**File:** `packages/web/src/components/SkipModal.tsx`

**Change:** Line 28 — replace `hover:bg-[#444444]` with `hover:bg-surface-hover`

**Before:**
```tsx
className="rounded-lg bg-surface-hover px-4 py-2 text-sm text-text-primary transition-colors hover:bg-[#444444]"
```

**After:**
```tsx
className="rounded-lg bg-surface-elevated px-4 py-2 text-sm text-text-primary transition-colors hover:bg-surface-hover"
```

**Note:** Also correct the rest-state from `bg-surface-hover` to `bg-surface-elevated`. The Cancel button at rest should sit on `surface-elevated` (`#282828`) and hover to `surface-hover` (`#333333`) — consistent with how the NpVoteButton works (`bg-surface-elevated` → `hover:bg-surface-hover`).

**Expected result:** No raw hex values in `SkipModal.tsx`. Cancel button uses the correct design tokens for both rest and hover states.

---

### Task 2: Use `WEEKLY_SKIP_LIMIT` constant in `LuckySkipButton.tsx`

**File:** `packages/web/src/components/LuckySkipButton.tsx`

**Change:**
1. Add import: `import { WEEKLY_SKIP_LIMIT } from "@music-player/shared";`
2. Replace the hardcoded `"1"` in the button label with `{WEEKLY_SKIP_LIMIT}`

**Before:**
```tsx
⚡ Lucky Skip (1 remaining this week)
```

**After:**
```tsx
⚡ Lucky Skip ({WEEKLY_SKIP_LIMIT} remaining this week)
```

**Expected result:** Button label derives skip count from the shared constant. No magic numbers in the component.

---

## Verification Steps

1. `pnpm -r typecheck` — no type errors
2. `pnpm lint` — no lint warnings
3. Visually confirm: no raw hex values remain in `SkipModal.tsx` or `LuckySkipButton.tsx`
4. Confirm `WEEKLY_SKIP_LIMIT` is imported from `@music-player/shared` (not re-declared)
