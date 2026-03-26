# Sprint 3 Polish Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** Fix all Sprint 3 issues — modal focus trap, button focus states, Socket.IO reconnection backoff, typography scale, and color token migration — in a single PR.

**Architecture:** All changes are in `packages/web`. Sections 1–2 are behavioral (accessibility + socket config). Sections 3–4 are mechanical find-replace (typography + colors). No server changes needed.

**Tech Stack:** React 19, Tailwind v4, `focus-trap-react` (new dep), Socket.IO client, Vitest + @testing-library/react.

---

## Task 1: Install focus-trap-react and set up branch

**Files:**
- Modify: `packages/web/package.json`

**Step 1: Create the branch**

```bash
git checkout -b fix/46-sprint-3-polish
```

**Step 2: Install the dependency**

```bash
pnpm --filter @music-player/web add focus-trap-react
```

Expected: `focus-trap-react` added to `packages/web/package.json` dependencies.

**Step 3: Verify types are included**

`focus-trap-react` ships its own types — no `@types/` package needed.

**Step 4: Commit**

```bash
git add packages/web/package.json pnpm-lock.yaml
git commit -m "chore: install focus-trap-react"
```

---

## Task 2: Add focus trap to ModalOverlay

**Files:**
- Modify: `packages/web/src/components/ModalOverlay.tsx`
- Modify: `packages/web/src/components/ModalOverlay.test.tsx`

### Step 1: Write the failing tests first

Add these two tests to `packages/web/src/components/ModalOverlay.test.tsx`, after the existing `"calls onClose on Escape key"` test:

```typescript
it("traps focus inside the modal", async () => {
  const user = userEvent.setup();
  const onClose = vi.fn();
  render(
    <ModalOverlay onClose={onClose}>
      <button type="button">First</button>
      <button type="button">Second</button>
    </ModalOverlay>,
  );

  // Tab should cycle within the modal, not escape
  await user.tab();
  expect(screen.getByText("First")).toHaveFocus();
  await user.tab();
  expect(screen.getByText("Second")).toHaveFocus();
  await user.tab();
  // Focus wraps back to first element
  expect(screen.getByText("First")).toHaveFocus();
});

it("does not expose focus outside the modal on shift+tab", async () => {
  const user = userEvent.setup();
  const onClose = vi.fn();
  render(
    <>
      <button type="button">Outside</button>
      <ModalOverlay onClose={onClose}>
        <button type="button">Inside</button>
      </ModalOverlay>
    </>,
  );

  screen.getByText("Inside").focus();
  await user.tab({ shift: true });
  // Focus must NOT move to Outside button
  expect(screen.getByText("Outside")).not.toHaveFocus();
});
```

**Step 2: Run tests to confirm they fail**

```bash
pnpm test:web -- --reporter=verbose ModalOverlay
```

Expected: the two new tests FAIL (focus trap not yet implemented).

**Step 3: Implement focus trap in ModalOverlay.tsx**

Replace the entire file with:

```typescript
import FocusTrap from "focus-trap-react";
import type { MouseEvent, ReactNode } from "react";
import { useEffect } from "react";

interface ModalOverlayProps {
  children: ReactNode;
  onClose: () => void;
  label?: string;
}

export function ModalOverlay({ children, onClose, label }: ModalOverlayProps): ReactNode {
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent): void {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  function handleBackdropClick(e: MouseEvent<HTMLDivElement>): void {
    if (e.target === e.currentTarget) onClose();
  }

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: keyboard handling via document-level useEffect for reliable Escape key
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={label}
      onClick={handleBackdropClick}
    >
      <FocusTrap>
        {/* biome-ignore lint/a11y/noStaticElementInteractions: stopPropagation prevents backdrop close when clicking modal content */}
        {/* biome-ignore lint/a11y/useKeyWithClickEvents: keyboard handling via document-level useEffect */}
        <div
          className="mx-4 w-full max-w-md"
          onClick={(e: MouseEvent<HTMLDivElement>) => e.stopPropagation()}
        >
          {children}
        </div>
      </FocusTrap>
    </div>
  );
}
```

**Step 4: Run all ModalOverlay tests**

```bash
pnpm test:web -- --reporter=verbose ModalOverlay
```

Expected: ALL tests pass including the two new focus trap tests.

**Step 5: Type-check and lint**

```bash
pnpm -r typecheck && pnpm lint
```

Expected: no errors.

**Step 6: Commit**

```bash
git add packages/web/src/components/ModalOverlay.tsx packages/web/src/components/ModalOverlay.test.tsx
git commit -m "feat: add focus trap to ModalOverlay (H11)"
```

---

## Task 3: Add focus ring to buttons in admin/blacklist.tsx

**Files:**
- Modify: `packages/web/src/routes/_app/admin/blacklist.tsx`

> **Context:** `app.css` already defines a `.focus-ring` utility:
> ```css
> .focus-ring {
>   @apply focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-accent
>          focus-visible:ring-offset-2 focus-visible:ring-offset-page-bg;
> }
> ```
> Use `focus-ring` class on all interactive elements rather than repeating inline focus classes.

**Step 1: Read the full file to identify all interactive elements**

```bash
grep -n "button\|<a " packages/web/src/routes/_app/admin/blacklist.tsx
```

**Step 2: Add `focus-ring` to all buttons and interactive elements**

For every `<button>` and clickable element in `blacklist.tsx`, add `focus-ring` to its `className`. The cancel button around line 170-175 is the primary target (H12), but apply to all buttons in the file for consistency.

Example — before:
```tsx
<button
  type="button"
  onClick={() => setConfirmUnblock(null)}
  className="rounded-lg px-3 py-1.5 text-sm text-text-secondary hover:text-text-primary"
>
  Cancel
</button>
```

After:
```tsx
<button
  type="button"
  onClick={() => setConfirmUnblock(null)}
  className="focus-ring rounded-lg px-3 py-1.5 text-sm text-text-secondary hover:text-text-primary"
>
  Cancel
</button>
```

Apply the same `focus-ring` addition to ALL other buttons in the file (Block Song, Submit, Unblock, genre toggles if they are `<button>` elements).

**Step 3: Type-check and lint**

```bash
pnpm -r typecheck && pnpm lint
```

Expected: no errors.

**Step 4: Commit**

```bash
git add packages/web/src/routes/_app/admin/blacklist.tsx
git commit -m "fix: add focus-ring to all buttons in blacklist page (H12)"
```

---

## Task 4: Add Socket.IO reconnection backoff

**Files:**
- Modify: `packages/web/src/lib/socket.ts`

**Step 1: Update the `io()` call**

The current file has `io({ autoConnect: true })` at line 6. Replace just that line with:

```typescript
export const socket: Socket<SocketEventMap> = io({
  autoConnect: true,
  reconnectionDelay: 1000,
  reconnectionDelayMax: 30000,
  reconnectionAttempts: 10,
  randomizationFactor: 0.5,
});
```

Full updated file for reference:

```typescript
import type { SocketEventMap } from "@music-player/shared";
import { io, type Socket } from "socket.io-client";

// Connect to same origin — the dev server proxies /socket.io to the API server.
// In production, configure a reverse proxy for /socket.io instead.
export const socket: Socket<SocketEventMap> = io({
  autoConnect: true,
  reconnectionDelay: 1000,
  reconnectionDelayMax: 30000,
  reconnectionAttempts: 10,
  randomizationFactor: 0.5,
});

socket.on("connect_error", (err) => {
  console.error("[socket] connect_error:", err.message);
});

socket.on("disconnect", (reason) => {
  console.warn("[socket] disconnected:", reason);
});

socket.io.on("reconnect_failed", () => {
  console.error("[socket] reconnect failed after all attempts");
});

/** Reconnect with demo query parameter for room assignment. */
export function reconnectSocket(isDemo: boolean): void {
  socket.disconnect();
  if (isDemo) {
    socket.io.opts.query = { demo: "true" };
  } else {
    socket.io.opts.query = {};
  }
  socket.connect();
}
```

**Step 2: Type-check and lint**

```bash
pnpm -r typecheck && pnpm lint
```

Expected: no errors.

**Step 3: Commit**

```bash
git add packages/web/src/lib/socket.ts
git commit -m "fix: add exponential backoff to Socket.IO reconnection"
```

---

## Task 5: Add typography scale tokens to app.css

**Files:**
- Modify: `packages/web/src/styles/app.css`

**Step 1: Add tokens to the `@theme` block**

In `app.css`, the `@theme` block currently ends with `--font-jakarta` and the gradient. Add the following typography tokens **inside** the `@theme` block, after `--font-jakarta`:

```css
  /* Typography scale */
  --text-2xs: 0.5625rem;
  --text-xs-tight: 0.625rem;
  --text-xs-plus: 0.6875rem;
  --text-sm-tight: 0.75rem;
  --text-sm-plus: 0.8125rem;
  --text-xl-plus: 1.75rem;
  --text-2xl-plus: 2rem;
```

The `@theme` block should look like:

```css
@theme {
  --color-page-bg: #121212;
  --color-surface: #1e1e1e;
  --color-surface-elevated: #282828;
  --color-surface-hover: #333333;
  --color-border: #333333;
  --color-green-accent: #1db954;
  --color-green-hover: #1ed760;
  --color-orange-accent: #ff6b35;
  --color-red-accent: #e74c3c;
  --color-yellow-accent: #f5a623;
  --color-blue-accent: #4a9eff;
  --color-amber-accent: #f5a623;
  --color-rose-accent: #e05c77;
  --color-sky-accent: #38bdf8;
  --color-text-primary: #ffffff;
  --color-text-secondary: #b3b3b3;
  --color-text-muted: #6a6a6a;
  --color-overlay: rgba(0, 0, 0, 0.7);
  --color-toggle-inactive: #6a6a6a;
  --font-jakarta: "Plus Jakarta Sans", sans-serif;
  /* Typography scale */
  --text-2xs: 0.5625rem;
  --text-xs-tight: 0.625rem;
  --text-xs-plus: 0.6875rem;
  --text-sm-tight: 0.75rem;
  --text-sm-plus: 0.8125rem;
  --text-xl-plus: 1.75rem;
  --text-2xl-plus: 2rem;
  --gradient-page-bg-overlay: linear-gradient(
    to bottom,
    color-mix(in srgb, var(--color-page-bg) 0%, transparent) 0%,
    color-mix(in srgb, var(--color-page-bg) 67%, transparent) 65%,
    color-mix(in srgb, var(--color-page-bg) 93%, transparent) 100%
  );
}
```

> Note: Color tokens are added here too (Task 6 uses them). Do both in this step.

**Step 2: Verify Tailwind picks up the new tokens**

```bash
pnpm -r typecheck && pnpm lint
```

Expected: no errors.

**Step 3: Commit**

```bash
git add packages/web/src/styles/app.css
git commit -m "feat: add typography scale and color tokens to @theme (H8, H9, H10)"
```

---

## Task 6: Replace all arbitrary text sizes project-wide

**Files:** ~26 files in `packages/web/src/`

**Step 1: Run global find-replace for each size**

Execute these in order (each is a separate sed command):

```bash
# 9px → text-2xs
find packages/web/src -name "*.tsx" -o -name "*.ts" | xargs sed -i '' 's/text-\[9px\]/text-2xs/g'

# 10px → text-xs-tight
find packages/web/src -name "*.tsx" -o -name "*.ts" | xargs sed -i '' 's/text-\[10px\]/text-xs-tight/g'

# 11px → text-xs-plus
find packages/web/src -name "*.tsx" -o -name "*.ts" | xargs sed -i '' 's/text-\[11px\]/text-xs-plus/g'

# 12px → text-sm-tight
find packages/web/src -name "*.tsx" -o -name "*.ts" | xargs sed -i '' 's/text-\[12px\]/text-sm-tight/g'

# 13px → text-sm-plus
find packages/web/src -name "*.tsx" -o -name "*.ts" | xargs sed -i '' 's/text-\[13px\]/text-sm-plus/g'

# 28px → text-xl-plus
find packages/web/src -name "*.tsx" -o -name "*.ts" | xargs sed -i '' 's/text-\[28px\]/text-xl-plus/g'

# 32px → text-2xl-plus
find packages/web/src -name "*.tsx" -o -name "*.ts" | xargs sed -i '' 's/text-\[32px\]/text-2xl-plus/g'
```

**Step 2: Verify no arbitrary text sizes remain**

```bash
grep -r 'text-\[[0-9]*px\]' packages/web/src --include="*.tsx" --include="*.ts"
```

Expected: no output (zero matches).

**Step 3: Type-check and lint**

```bash
pnpm -r typecheck && pnpm lint
```

Expected: no errors.

**Step 4: Run tests to catch any broken test assertions**

```bash
pnpm test:web
```

Expected: all tests pass. If any test asserts a class name like `"text-[11px]"`, update the assertion to the new token name.

**Step 5: Commit**

```bash
git add packages/web/src
git commit -m "refactor: replace arbitrary text sizes with typography scale tokens (H8)"
```

---

## Task 7: Replace all non-design-system colors project-wide

**Files:** ~8 files in `packages/web/src/`

> **Context:** Color tokens were added to `app.css` in Task 5.

**Step 1: Replace red variants**

```bash
# red-500 opacity variants → red-accent
find packages/web/src -name "*.tsx" -o -name "*.ts" | xargs sed -i '' \
  -e 's/red-500\/\([0-9]*\)/red-accent\/\1/g' \
  -e 's/red-400\/\([0-9]*\)/red-accent\/\1/g' \
  -e 's/\btext-red-500\b/text-red-accent/g' \
  -e 's/\btext-red-400\b/text-red-accent/g' \
  -e 's/\btext-red-300\b/text-red-accent/g' \
  -e 's/\bborder-red-500\b/border-red-accent/g' \
  -e 's/\bbg-red-500\b/bg-red-accent/g'
```

**Step 2: Replace blue variants**

```bash
find packages/web/src -name "*.tsx" -o -name "*.ts" | xargs sed -i '' \
  -e 's/\btext-blue-400\b/text-blue-accent/g' \
  -e 's/\btext-blue-300\b/text-blue-accent/g' \
  -e 's/\bhover:text-blue-300\b/hover:text-blue-accent/g' \
  -e 's/\bhover:text-blue-400\b/hover:text-blue-accent/g'
```

**Step 3: Replace amber variants**

```bash
find packages/web/src -name "*.tsx" -o -name "*.ts" | xargs sed -i '' \
  -e 's/amber-500\/\([0-9]*\)/amber-accent\/\1/g' \
  -e 's/\btext-amber-400\b/text-amber-accent/g' \
  -e 's/\bbg-amber-500\b/bg-amber-accent/g'
```

**Step 4: Replace rose variants**

```bash
find packages/web/src -name "*.tsx" -o -name "*.ts" | xargs sed -i '' \
  -e 's/rose-500\/\([0-9]*\)/rose-accent\/\1/g' \
  -e 's/\btext-rose-400\b/text-rose-accent/g' \
  -e 's/\bborder-rose-400\b/border-rose-accent/g' \
  -e 's/\bbg-rose-400\b/bg-rose-accent/g'
```

**Step 5: Replace sky variants**

```bash
find packages/web/src -name "*.tsx" -o -name "*.ts" | xargs sed -i '' \
  -e 's/sky-400\/\([0-9]*\)/sky-accent\/\1/g' \
  -e 's/\btext-sky-400\b/text-sky-accent/g' \
  -e 's/\bbg-sky-400\b/bg-sky-accent/g' \
  -e 's/\bring-sky-400\b/ring-sky-accent/g'
```

**Step 6: Verify no non-design-system colors remain**

```bash
grep -rn '\bred-[345][0-9][0-9]\b\|\bblue-[345][0-9][0-9]\b\|\bamber-[345][0-9][0-9]\b\|\brose-[345][0-9][0-9]\b\|\bsky-[345][0-9][0-9]\b' \
  packages/web/src --include="*.tsx" --include="*.ts"
```

Expected: no output. If any remain, fix them manually by opening the file and applying the correct token.

**Step 7: Type-check, lint, and run tests**

```bash
pnpm -r typecheck && pnpm lint && pnpm test:web
```

Expected: all pass. If a test asserts `"bg-sky-400"` (e.g., `PlaylistQueueSection.test.tsx:245`), update it to `"bg-sky-accent"`.

**Step 8: Commit**

```bash
git add packages/web/src
git commit -m "refactor: replace non-design-system Tailwind colors with design tokens (H10)"
```

---

## Task 8: Final verification and PR readiness

**Step 1: Full typecheck + lint**

```bash
pnpm -r typecheck && pnpm lint
```

Expected: zero errors.

**Step 2: Full test suite**

```bash
pnpm test
```

Expected: all tests pass.

**Step 3: Verify acceptance criteria with grep checks**

```bash
# No arbitrary text sizes remain
echo "=== Arbitrary text sizes ===" && grep -r 'text-\[[0-9]*px\]' packages/web/src --include="*.tsx" --include="*.ts" | wc -l

# No non-design-system colors remain
echo "=== Non-design-system colors ===" && grep -rn '\bred-[345][0-9][0-9]\b\|\bblue-[345][0-9][0-9]\b\|\bamber-[345][0-9][0-9]\b\|\brose-[345][0-9][0-9]\b\|\bsky-[345][0-9][0-9]\b' packages/web/src --include="*.tsx" --include="*.ts" | wc -l
```

Expected: both counts are `0`.

**Step 4: Verify socket config**

```bash
grep -A 6 "export const socket" packages/web/src/lib/socket.ts
```

Expected: output shows `reconnectionDelay`, `reconnectionDelayMax`, `reconnectionAttempts`, `randomizationFactor`.

**Step 5: Verify focus-trap-react in ModalOverlay**

```bash
grep "FocusTrap\|focus-trap" packages/web/src/components/ModalOverlay.tsx
```

Expected: `import FocusTrap from "focus-trap-react"` and `<FocusTrap>` both present.

**Step 6: Final commit (if any remaining changes)**

```bash
git status
# Only commit if there are unstaged changes not yet captured above
```

**Step 7: Push branch**

```bash
git push -u origin fix/46-sprint-3-polish
```

---

## Acceptance Criteria Checklist

- [ ] `focus-trap-react` installed in `packages/web/package.json`
- [ ] `ModalOverlay.tsx` wraps content in `<FocusTrap>`
- [ ] Keyboard users cannot tab outside an open modal
- [ ] Focus returns to trigger element when modal closes
- [ ] `ModalOverlay.test.tsx` has passing focus trap tests
- [ ] Cancel button and all buttons in `admin/blacklist.tsx` have `focus-ring` class
- [ ] `lib/socket.ts` has `reconnectionDelay`, `reconnectionDelayMax`, `reconnectionAttempts`, `randomizationFactor`
- [ ] 7 typography tokens added to `app.css` `@theme` block
- [ ] 4 color tokens added to `app.css` `@theme` block
- [ ] Zero `text-[Npx]` arbitrary sizes remain in `packages/web/src`
- [ ] Zero `red-[345]00`, `blue-400`, `amber-[45]00`, `rose-[45]00`, `sky-400` remain in `packages/web/src`
- [ ] `pnpm -r typecheck` passes
- [ ] `pnpm lint` passes
- [ ] `pnpm test` passes
