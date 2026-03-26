# Fix: Lighter Dark Theme Color Pattern

**Bug description:** The dark theme uses extremely deep near-black backgrounds (#0f0d0a, #1a1410, #241e18) which feel too heavy/oppressive. User wants a lighter, softer dark theme.

**Root cause:** Color tokens in the `[data-theme="dark"]` block use very low-lightness values (HSL L ~4-10%). A lighter dark theme should use mid-dark values (HSL L ~14-22%) for better readability and a warmer, more inviting feel.

**Design Reference:**
- File: `packages/web/src/styles/app.css` (lines 73-104)
- No `.pen` design file — token spec defined below

**New lighter dark palette (warm terracotta):**

| Token | Old | New | Rationale |
|---|---|---|---|
| `--color-page-bg` | `#0f0d0a` | `#1c1917` | stone-900, warm charcoal instead of near-black |
| `--color-surface` | `#1a1410` | `#292524` | stone-800, visible card elevation |
| `--color-surface-elevated` | `#241e18` | `#352f2b` | warmer mid-dark, clear modal/popover layer |
| `--color-surface-hover` | `#2e2520` | `#44403c` | stone-700, obvious hover state |
| `--color-border` | `#2e2520` | `#44403c` | matches hover for subtle borders |
| `--color-accent-soft` | `#2e1e18` | `#3c2418` | slightly brighter terracotta tint bg |
| `--color-text-primary` | `#f0ece6` | `#f5f5f4` | stone-100, slightly brighter text |
| `--color-text-secondary` | `#a89a90` | `#a8a29e` | stone-400, better contrast |
| `--color-text-muted` | `#6b5e58` | `#78716c` | stone-500, still readable |
| `--color-text-inverse` | `#0f0d0a` | `#1c1917` | matches new page-bg |
| `--color-toggle-inactive` | `#6b5e58` | `#78716c` | matches new muted |
| `--color-overlay` | `rgba(0,0,0,0.6)` | `rgba(0,0,0,0.5)` | slightly lighter overlay |

Accent colors (`--color-accent-primary`, `--color-accent-primary-hover`, `--color-accent-secondary`, legacy mappings) stay **unchanged** — they already pop well against both dark levels.

Shadows get slightly softer to match the lighter surface:

| Token | New |
|---|---|
| `--shadow-2xs` | `0 1px 2px 0 rgba(0, 0, 0, 0.12)` |
| `--shadow-xs` | `0 2px 4px 0 rgba(0, 0, 0, 0.15)` |
| `--shadow-sm` | `0 2px 8px rgba(0, 0, 0, 0.2)` |
| `--shadow-md` | `0 4px 20px rgba(218, 75, 44, 0.1)` |

---

## Fix Tasks

### Task 1: Update dark theme CSS tokens

**File:** `packages/web/src/styles/app.css`
**What:** Replace the entire `[data-theme="dark"] { ... }` block (lines 73-104) with the lighter palette values from the table above.
**Expected result:** Dark theme backgrounds shift from near-black to warm charcoal/stone tones. Text contrast improves. Accent colors remain identical.

---

## Verification Steps

1. `pnpm -r typecheck` — no type errors
2. `pnpm -r lint` — no lint errors
3. Visual: dark theme should feel noticeably lighter and warmer, with clear surface elevation hierarchy
