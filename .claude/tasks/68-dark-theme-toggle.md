# Task 68 — Dark Theme Toggle (Orange/Black/White)

**Phase:** 6 — Polish & UX
**Depends on:** 55 (silentium-branding-rebrand)
**Branch:** `feat/68-dark-theme-toggle`

---

## Goal

Add a toggleable dark mode to SilentiumFM alongside the existing warm minimalist light theme. The dark theme uses warm dark backgrounds (brown-tinted blacks echoing the terracotta palette), the same terracotta orange accent (`#da4b2c`), and off-white text. A sun/moon toggle button lives in the header. User preference persists to `localStorage` with OS preference as fallback.

---

## Color Tokens

| Token | Light (existing) | Dark (new) |
|-------|-----------------|------------|
| `--color-page-bg` | `#f7f5f0` | `#0f0d0a` |
| `--color-surface` | `#fcf9f2` | `#1a1410` |
| `--color-surface-elevated` | `#ffffff` | `#241e18` |
| `--color-surface-hover` | `#f5f0e8` | `#2e2520` |
| `--color-accent-primary` | `#da4b2c` | `#da4b2c` |
| `--color-accent-primary-hover` | `#c73a1f` | `#c73a1f` |
| `--color-accent-secondary` | `#d48572` | `#b8654e` |
| `--color-accent-soft` | `#f5e5e1` | `#2e1e18` |
| `--color-text-primary` | `#1d1d1f` | `#f0ece6` |
| `--color-text-secondary` | `#6b6b6b` | `#a89a90` |
| `--color-text-muted` | `#9e908a` | `#6b5e58` |
| `--color-border` | `#e8e4dc` | `#2e2520` |

Shadows in dark mode should reduce opacity to avoid harsh contrast. The terracotta accent color is unchanged — it reads well on both light and dark backgrounds.

---

## Implementation Scope

### 1. `packages/web/src/styles/app.css`
Add a `[data-theme="dark"]` block redefining all `--color-*` variables. No changes to shadow or spacing tokens.

### 2. `packages/web/src/hooks/useTheme.ts`
New hook:
- State: `'light' | 'dark'`
- On mount: read `localStorage.getItem('theme')`, fall back to `window.matchMedia('(prefers-color-scheme: dark)')`
- On toggle: flip state, write to `localStorage`, set `document.documentElement.setAttribute('data-theme', ...)`

### 3. Toggle Button
- Sun icon (light mode) / Moon icon (dark mode) — use existing `lucide-react` icons (`Sun`, `Moon`)
- Placed in the top-right of `PageWrapper.tsx` header area
- Smooth icon swap with a small CSS transition

### 4. `packages/web/src/styles/guided-demo.css`
Update the Driver.js highlight colors to work on dark backgrounds (use `--color-accent-primary` variable instead of hardcoded values).

---

## Acceptance Criteria

- [ ] Dark theme colors match the approved token table
- [ ] Toggle button visible in header on all pages
- [ ] Clicking toggle switches between light and dark instantly
- [ ] Preference persists across page reloads (localStorage)
- [ ] On first visit, OS preference (`prefers-color-scheme`) is respected
- [ ] No flicker on page load (theme applied before first paint)
- [ ] All existing components render correctly in dark mode (no hardcoded light colors)
- [ ] Guided demo highlight colors visible in dark mode
- [ ] Reduced motion preference still respected for doodle animations
