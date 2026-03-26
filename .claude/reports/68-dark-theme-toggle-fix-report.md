# Fix Report: Lighter Dark Theme Color Pattern

## Bug Description
The dark theme used extremely deep near-black backgrounds (#0f0d0a, #1a1410, #241e18) which felt too heavy and oppressive. User requested a lighter, softer dark theme.

## Root Cause
Color tokens in the `[data-theme="dark"]` block used very low-lightness values (HSL L ~4-10%). Needed mid-dark values (HSL L ~14-22%) for a warmer, more inviting feel.

## Fix Applied

Updated all background, text, and shadow tokens in the dark theme block to use Tailwind's stone palette as a warm base:

| Token | Old | New |
|---|---|---|
| `--color-page-bg` | `#0f0d0a` | `#1c1917` (stone-900) |
| `--color-surface` | `#1a1410` | `#292524` (stone-800) |
| `--color-surface-elevated` | `#241e18` | `#352f2b` |
| `--color-surface-hover` | `#2e2520` | `#44403c` (stone-700) |
| `--color-border` | `#2e2520` | `#44403c` |
| `--color-accent-soft` | `#2e1e18` | `#3c2418` |
| `--color-text-primary` | `#f0ece6` | `#f5f5f4` (stone-100) |
| `--color-text-secondary` | `#a89a90` | `#a8a29e` (stone-400) |
| `--color-text-muted` | `#6b5e58` | `#78716c` (stone-500) |
| `--color-text-inverse` | `#0f0d0a` | `#1c1917` |
| `--color-toggle-inactive` | `#6b5e58` | `#78716c` |
| `--color-overlay` | `rgba(0,0,0,0.6)` | `rgba(0,0,0,0.5)` |

Shadows slightly softened. Accent colors unchanged.

## Files Modified
- `packages/web/src/styles/app.css` — updated `[data-theme="dark"]` block

## Design Fidelity Notes
No `.pen` design file — palette based on Tailwind stone scale with warm terracotta accent compatibility.

## Verification Results
- `pnpm -r typecheck`: all packages pass
- `pnpm -r lint`: all packages pass, no issues

## Follow-up
- Manual browser testing recommended to confirm the lighter palette feels right across all pages
