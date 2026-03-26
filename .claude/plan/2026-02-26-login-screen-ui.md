# Login Screen UI Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** Replace the placeholder login page with the designed two-panel login screen from `designs/screen-7-login.pen`.

**Architecture:** Pure UI replacement — no new routes, no server changes. The existing `/login` route in `packages/web/src/routes/login.tsx` is replaced with a pixel-faithful implementation of the design. The left panel uses a background image (`designs/images/generated-1772092770058.png`) with a gradient overlay and brand text; the right panel contains the Slack sign-in button. All visual tokens (colors, fonts) are expressed as Tailwind utility classes or CSS custom properties matching the design variables.

**Tech Stack:** React 19, Tailwind CSS v4, TanStack Router (`createFileRoute`), Lucide React (icons), `@tanstack/react-router` redirect guard already in place.

---

## Design Reference

From `designs/screen-7-login.pen`:

| Token             | Value     |
| ----------------- | --------- |
| `$page-bg`        | `#121212` |
| `$green-accent`   | `#1DB954` |
| `$text-primary`   | `#FFFFFF` |
| `$text-secondary` | `#B3B3B3` |
| `$surface`        | `#1E1E1E` |
| `$text-muted`     | `#6A6A6A` |

**Layout:**

- 1440×900 two-column screen (50/50 split: left 720px, right fills)
- **Left panel**: Background image `designs/images/generated-1772092770058.png` with a vertical gradient overlay (transparent → `#121212DD` at 70% → `#121212FF`), padding 48px, bottom-aligned brand group
  - Brand group: radio icon (Lucide `Radio`, 32×32, green) + "SilentiumFM" text (28px, 700 weight) + tagline "Your office jukebox.\nVote. Queue. Vibe together." (20px, normal weight, secondary color)
- **Right panel**: `#1E1E1E` bg, centered form container (360px wide), vertical gap 32px
  - Welcome group: "Welcome back" (32px, 700) + "Sign in to continue to SilentiumFM" (14px)
  - Slack button: full-width, height 52px, `#1DB954` bg, radius 12px, Lucide `Slack` icon (22×22, dark) + "Sign in with Slack" text (16px, 600 weight, dark `#121212`)

---

## Task 1: Install Lucide React

**Files:**

- Modify: `packages/web/package.json`

**Step 1: Add lucide-react dependency**

```bash
pnpm --filter @music-player/web add lucide-react
```

**Step 2: Verify installation**

```bash
pnpm --filter @music-player/web typecheck
```

Expected: No errors related to lucide-react.

**Step 3: Commit**

```bash
git add packages/web/package.json pnpm-lock.yaml
git commit -m "chore(web): add lucide-react for icon support"
```

---

## Task 2: Add Design Tokens to Tailwind (CSS Custom Properties)

**Files:**

- Modify: `packages/web/src/styles/app.css`

The design uses 6 color tokens. We add them as CSS custom properties in the `@theme` layer so Tailwind v4 can reference them as `bg-[var(--color-page-bg)]` or via named utilities.

**Step 1: Read the current app.css**

Read `packages/web/src/styles/app.css`. It currently contains only `@import "tailwindcss";`.

**Step 2: Add design tokens**

Edit `packages/web/src/styles/app.css` to:

```css
@import "tailwindcss";

@theme {
  --color-page-bg: #121212;
  --color-surface: #1e1e1e;
  --color-green-accent: #1db954;
  --color-text-primary: #ffffff;
  --color-text-secondary: #b3b3b3;
  --color-text-muted: #6a6a6a;
  --font-jakarta: "Plus Jakarta Sans", sans-serif;
}
```

> **Why:** Tailwind v4 uses `@theme` for design tokens. Defining them here makes them available as `bg-page-bg`, `text-green-accent`, etc. throughout the codebase.

**Step 3: Verify lint**

```bash
pnpm lint
```

Expected: No errors.

**Step 4: Commit**

```bash
git add packages/web/src/styles/app.css
git commit -m "feat(web): add SilentiumFM design tokens to Tailwind theme"
```

---

## Task 3: Copy Background Image Asset

The left panel uses a background image from the designs folder.

**Files:**

- Create: `packages/web/public/images/login-bg.png` (copy from designs)

**Step 1: Copy the image to the public folder**

```bash
mkdir -p packages/web/public/images
cp designs/images/generated-1772092770058.png packages/web/public/images/login-bg.png
```

> **Why:** Vite serves files from `packages/web/public/` at the root URL. The image will be accessible as `/images/login-bg.png`.

**Step 2: Verify the file exists**

```bash
ls packages/web/public/images/login-bg.png
```

Expected: file listed.

**Step 3: Commit**

```bash
git add packages/web/public/images/login-bg.png
git commit -m "feat(web): add login background image asset"
```

---

## Task 4: Implement the LoginPage Component

This is the main implementation task. We replace the placeholder `LoginPage` in `packages/web/src/routes/login.tsx` with the two-panel design.

**Files:**

- Modify: `packages/web/src/routes/login.tsx`

**Step 1: Read the current file**

Read `packages/web/src/routes/login.tsx` to understand the existing route boilerplate.

**Step 2: Replace the LoginPage component**

Replace the file contents with:

```tsx
import { createFileRoute, redirect } from "@tanstack/react-router";
import { Radio, Slack } from "lucide-react";

export const Route = createFileRoute("/login")({
  beforeLoad: ({ context }) => {
    if (context.user) {
      throw redirect({ to: "/" });
    }
  },
  component: LoginPage,
});

function LoginPage() {
  return (
    <div className="flex min-h-screen w-full bg-[#121212]">
      <LeftPanel />
      <RightPanel />
    </div>
  );
}

function LeftPanel() {
  return (
    <div
      className="relative hidden w-[720px] shrink-0 lg:flex flex-col justify-end p-12"
      style={{
        backgroundImage: "url('/images/login-bg.png')",
        backgroundSize: "cover",
        backgroundPosition: "center",
      }}
    >
      {/* Gradient overlay */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "linear-gradient(to bottom, #12121200 0%, #121212DD 70%, #121212FF 100%)",
        }}
      />
      {/* Brand content */}
      <div className="relative z-10 flex flex-col gap-4">
        <div className="flex items-center gap-2.5">
          <Radio className="text-[#1DB954]" size={32} strokeWidth={2} />
          <span
            className="text-[#FFFFFF] text-[28px] font-bold leading-none"
            style={{
              fontFamily:
                "var(--font-jakarta, 'Plus Jakarta Sans', sans-serif)",
            }}
          >
            SilentiumFM
          </span>
        </div>
        <p
          className="text-[#B3B3B3] text-xl font-normal leading-relaxed"
          style={{
            fontFamily: "var(--font-jakarta, 'Plus Jakarta Sans', sans-serif)",
          }}
        >
          Your office jukebox.
          <br />
          Vote. Queue. Vibe together.
        </p>
      </div>
    </div>
  );
}

function RightPanel() {
  const slackAuthUrl = `${import.meta.env.VITE_SERVER_URL}/auth/slack`;

  return (
    <div className="flex flex-1 items-center justify-center bg-[#1E1E1E] px-20 py-12">
      <div className="flex w-[360px] flex-col items-center gap-8">
        <WelcomeGroup />
        <SlackButton href={slackAuthUrl} />
      </div>
    </div>
  );
}

function WelcomeGroup() {
  return (
    <div className="flex w-full flex-col items-center gap-2">
      <h1
        className="text-[#FFFFFF] text-[32px] font-bold leading-tight"
        style={{
          fontFamily: "var(--font-jakarta, 'Plus Jakarta Sans', sans-serif)",
        }}
      >
        Welcome back
      </h1>
      <p
        className="text-[#B3B3B3] text-sm font-normal"
        style={{
          fontFamily: "var(--font-jakarta, 'Plus Jakarta Sans', sans-serif)",
        }}
      >
        Sign in to continue to SilentiumFM
      </p>
    </div>
  );
}

interface SlackButtonProps {
  href: string;
}

function SlackButton({ href }: SlackButtonProps) {
  return (
    <a
      href={href}
      className="flex w-full h-[52px] items-center justify-center gap-3 rounded-xl bg-[#1DB954] transition-opacity hover:opacity-90"
    >
      <Slack size={22} color="#121212" strokeWidth={2} />
      <span
        className="text-[#121212] text-base font-semibold"
        style={{
          fontFamily: "var(--font-jakarta, 'Plus Jakarta Sans', sans-serif)",
        }}
      >
        Sign in with Slack
      </span>
    </a>
  );
}
```

**Step 3: Type-check**

```bash
pnpm -r typecheck
```

Expected: No errors.

**Step 4: Lint**

```bash
pnpm lint
```

Expected: No errors.

**Step 5: Commit**

```bash
git add packages/web/src/routes/login.tsx
git commit -m "feat(web): implement login screen UI from design spec"
```

---

## Task 5: Load Plus Jakarta Sans Font

The design uses "Plus Jakarta Sans" as the font family. We need to load it.

**Files:**

- Modify: `packages/web/src/routes/__root.tsx`

**Step 1: Read the current \_\_root.tsx**

Read `packages/web/src/routes/__root.tsx`.

**Step 2: Add Google Fonts link in the head**

In the `head()` function's `links` array, add the Google Fonts link:

```tsx
head: () => ({
  meta: [
    { charSet: "utf-8" },
    { name: "viewport", content: "width=device-width, initial-scale=1" },
    { title: "Music Player" },
  ],
  links: [
    { rel: "preconnect", href: "https://fonts.googleapis.com" },
    { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
    {
      rel: "stylesheet",
      href: "https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;600;700&display=swap",
    },
    { rel: "stylesheet", href: appCss },
  ],
}),
```

**Step 3: Type-check and lint**

```bash
pnpm -r typecheck && pnpm lint
```

Expected: No errors.

**Step 4: Commit**

```bash
git add packages/web/src/routes/__root.tsx
git commit -m "feat(web): load Plus Jakarta Sans font from Google Fonts"
```

---

## Task 6: Manual Smoke Test

**Step 1: Start the dev server**

```bash
pnpm dev
```

**Step 2: Visit the login page**

Open `https://localhost:3000/login` in a browser.

**Verify:**

- [ ] Two-column layout is visible
- [ ] Left panel shows the background image with gradient overlay
- [ ] "SilentiumFM" brand text and Radio icon are visible at the bottom left
- [ ] Tagline "Your office jukebox. Vote. Queue. Vibe together." is visible
- [ ] Right panel has dark (`#1E1E1E`) background
- [ ] "Welcome back" heading is centered
- [ ] "Sign in to continue to SilentiumFM" subtitle is visible
- [ ] Green "Sign in with Slack" button is full-width and clickable
- [ ] Slack button links to the server `/auth/slack` endpoint
- [ ] Left panel is hidden on small screens (below `lg` breakpoint)
- [ ] Font renders as Plus Jakarta Sans (check browser DevTools)

**Step 3: Verify auth redirect still works**

If already logged in, visiting `/login` should redirect to `/`. Confirm this still works.

---

## Notes

- The left panel is hidden on small screens (`hidden lg:flex`) to gracefully handle mobile where 50/50 layout breaks. The right panel takes full width.
- The background image `url('/images/login-bg.png')` is served from `packages/web/public/` which Vite maps to the root URL.
- `import.meta.env.VITE_SERVER_URL` is the existing pattern used in the old login page for the Slack OAuth link — no change needed there.
- No server changes, no new routes, no DB changes.
- No new shared constants needed — all values are design-specific UI colors that belong in the component, not shared constants.
