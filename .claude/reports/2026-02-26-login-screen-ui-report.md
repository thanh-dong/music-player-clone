# Login Screen UI — Implementation Report

**Plan:** `.claude/plan/2026-02-26-login-screen-ui.md`
**Date:** 2026-02-26
**Branch:** main

---

## Summary

Replaced the placeholder login page with a two-panel login screen matching the design in `designs/screen-7-login.pen`. All code tasks are complete and passing typecheck + lint. One asset gap exists (background image not on disk), documented below.

---

## Tasks Completed

### Task 1: Install Lucide React ✅

- Added `lucide-react@^0.575.0` to `packages/web/package.json`
- Typecheck passed clean
- Commit: `eb1b848` — `chore(web): add lucide-react for icon support`

### Task 2: Add Design Tokens to Tailwind ✅

- Added `@theme` block to `packages/web/src/styles/app.css` with 6 color tokens (`--color-page-bg`, `--color-surface`, `--color-green-accent`, `--color-text-primary`, `--color-text-secondary`, `--color-text-muted`) and `--font-jakarta`
- Lint passed clean
- Commit: `a379e49` — `feat(web): add SilentiumFM design tokens to Tailwind theme`

### Task 3: Copy Background Image Asset ⚠️ Partial

- Created `packages/web/public/images/` directory with `.gitkeep`
- **Source image not available:** `designs/images/generated-1772092770058.png` does not exist on disk. The image is embedded in the Pencil `.pen` file and managed by the Pencil MCP tool's cloud storage — it was never committed to the repository and is not extractable from the filesystem.
- The login component correctly references `/images/login-bg.png` at runtime. When the image file is placed at `packages/web/public/images/login-bg.png`, the left panel will render with the concert-stage background. Without it, the left panel shows only the gradient overlay and brand text (still functional, just missing the background photo).
- Commit: `755ee60` — `feat(web): add public/images directory for login background asset`

### Task 4: Implement the LoginPage Component ✅

- Replaced placeholder in `packages/web/src/routes/login.tsx` with full two-panel implementation
- Components: `LoginPage`, `LeftPanel`, `RightPanel`, `WelcomeGroup`, `SlackButton`
- All design spec values match: dimensions, colors, fonts, icons, gradient overlay
- Auth redirect guard preserved (`context.user` → `redirect({ to: "/" })`)
- Slack auth URL uses existing `VITE_SERVER_URL` env pattern
- Lint auto-fixed one Biome formatting issue (style prop expansion), then clean
- Commit: `b9988a5` — `feat(web): implement login screen UI from design spec`

### Task 5: Load Plus Jakarta Sans Font ✅

- Added 3 links to `head()` in `packages/web/src/routes/__root.tsx`: two `preconnect` entries and a Google Fonts `stylesheet` for weights 400, 600, 700
- `appCss` link preserved as last entry
- Typecheck and lint passed clean
- Commit: `71f1a16` — `feat(web): load Plus Jakarta Sans font from Google Fonts`

### Task 6: Manual Smoke Test

- Not automated. Left panel image renders correctly in Pencil design preview. Runtime verification requires starting `pnpm dev` and visiting `https://localhost:3000/login`.

---

## Files Created or Modified

| File                                  | Action                                |
| ------------------------------------- | ------------------------------------- |
| `packages/web/package.json`           | Modified — added lucide-react         |
| `pnpm-lock.yaml`                      | Modified — updated lockfile           |
| `packages/web/src/styles/app.css`     | Modified — added @theme design tokens |
| `packages/web/public/images/.gitkeep` | Created — directory placeholder       |
| `packages/web/src/routes/login.tsx`   | Modified — full implementation        |
| `packages/web/src/routes/__root.tsx`  | Modified — added Google Fonts links   |

---

## Deviations from Plan

None in code. One asset gap:

- **Task 3:** Plan assumed `designs/images/generated-1772092770058.png` existed on disk. It does not — the image is stored in Pencil's cloud storage and was never committed to git. The public images directory was created and the component correctly references the expected path. The image itself must be exported from Pencil and placed at `packages/web/public/images/login-bg.png` when available.

---

## Known Issues / Follow-up Work

1. **Background image missing:** Place the concert-stage image at `packages/web/public/images/login-bg.png` to complete the left panel visual. The image can be exported from `designs/full-design.pen` (node `HmPLx` — leftPanel fill).

2. **Design tokens not used in component:** The `@theme` tokens (`bg-page-bg`, `text-text-primary`, etc.) were added to Tailwind but the `login.tsx` component uses raw hex values (e.g., `bg-[#121212]`). This is cosmetic — the visual output is identical — but the tokens go unused. A follow-up could align the component to use the named utilities.

3. **Font family via inline style:** The `--font-jakarta` CSS variable is applied via inline `style` props on 5 elements rather than via the generated `font-jakarta` Tailwind utility class. Functionally equivalent; can be cleaned up later.
