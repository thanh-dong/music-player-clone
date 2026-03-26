# Doodle GIFs Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** Add playful hand-drawn doodle animations throughout the app using Lottie for complex animations and CSS/SVG for simple accents.

**Architecture:** Create a reusable `Doodle` component that supports both Lottie JSON animations and CSS/SVG animations. Store Lottie JSON files in `public/lottie/`. Use a registry pattern to map animation names to their sources.

**Tech Stack:** `lottie-react` for Lottie support, Tailwind CSS for styling, existing CSS animation patterns from app.css.

---

## Task 1: Install lottie-react Dependency

**Files:**
- Modify: `packages/web/package.json`

**Step 1: Add dependency**

```bash
cd /Users/admin/workspace/music-player/packages/web && pnpm add lottie-react
```

**Step 2: Verify installation**

Run: `pnpm install`
Expected: lottie-react added to dependencies

**Step 3: Commit**

```bash
git add packages/web/package.json pnpm-lock.yaml
pnpm commit -m "chore(web): add lottie-react for doodle animations"
```

---

## Task 2: Create Doodle Component with Lottie Support

**Files:**
- Create: `packages/web/src/components/Doodle.tsx`
- Create: `packages/web/src/components/Doodle.test.tsx`
- Create: `packages/web/src/lib/doodle-registry.ts`

**Step 1: Create doodle registry**

```typescript
// packages/web/src/lib/doodle-registry.ts
export type DoodleName =
  | "coffee-sip"
  | "music-note-dance"
  | "sad-headphone"
  | "confetti-burst"
  | "floating-notes";

interface DoodleConfig {
  src: string;
  width: number;
  height: number;
}

export const DOODLE_REGISTRY: Record<DoodleName, DoodleConfig> = {
  "coffee-sip": { src: "/lottie/coffee-sip.json", width: 120, height: 120 },
  "music-note-dance": { src: "/lottie/music-note-dance.json", width: 80, height: 80 },
  "sad-headphone": { src: "/lottie/sad-headphone.json", width: 120, height: 120 },
  "confetti-burst": { src: "/lottie/confetti-burst.json", width: 200, height: 200 },
  "floating-notes": { src: "/lottie/floating-notes.json", width: 100, height: 100 },
};
```

**Step 2: Create Doodle component**

```typescript
// packages/web/src/components/Doodle.tsx
import Lottie, { type LottieComponentProps } from "lottie-react";
import type { ReactNode } from "react";
import { DOODLE_REGISTRY, type DoodleName } from "../lib/doodle-registry.js";

interface DoodleProps {
  name: DoodleName;
  size?: number;
  loop?: boolean;
  autoplay?: boolean;
  className?: string;
}

export function Doodle({
  name,
  size,
  loop = true,
  autoplay = true,
  className = "",
}: DoodleProps): ReactNode {
  const config = DOODLE_REGISTRY[name];

  const lottieProps: LottieComponentProps = {
    path: config.src,
    loop,
    autoplay,
    style: {
      width: size ?? config.width,
      height: size ?? config.height,
    },
  };

  return (
    <div
      className={`inline-flex items-center justify-center ${className}`}
      aria-hidden="true"
    >
      <Lottie {...lottieProps} />
    </div>
  );
}
```

**Step 3: Write test**

```typescript
// packages/web/src/components/Doodle.test.tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Doodle } from "./Doodle.js";

vi.mock("lottie-react", () => ({
  default: vi.fn(() => <div data-testid="lottie-mock" />),
}));

describe("Doodle", () => {
  it("renders with default props", () => {
    render(<Doodle name="coffee-sip" />);
    expect(screen.getByTestId("lottie-mock")).toBeInTheDocument();
  });

  it("applies custom size", () => {
    render(<Doodle name="coffee-sip" size={200} />);
    expect(screen.getByTestId("lottie-mock")).toBeInTheDocument();
  });

  it("applies custom className", () => {
    render(<Doodle name="coffee-sip" className="my-class" />);
    const container = screen.getByTestId("lottie-mock").parentElement;
    expect(container).toHaveClass("my-class");
  });
});
```

**Step 4: Run test**

Run: `pnpm test:web -- Doodle.test.tsx`
Expected: PASS

**Step 5: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 6: Commit**

```bash
git add packages/web/src/components/Doodle.tsx packages/web/src/components/Doodle.test.tsx packages/web/src/lib/doodle-registry.ts
git commit -m "feat(web): add Doodle component with Lottie support"
```

---

## Task 3: Add CSS/SVG Animated Doodles

**Files:**
- Create: `packages/web/src/components/doodles/MusicNoteDoodle.tsx`
- Create: `packages/web/src/components/doodles/LoadingDotsDoodle.tsx`
- Modify: `packages/web/src/styles/app.css`

**Step 1: Create MusicNoteDoodle component**

```typescript
// packages/web/src/components/doodles/MusicNoteDoodle.tsx
import type { ReactNode } from "react";

interface MusicNoteDoodleProps {
  className?: string;
}

export function MusicNoteDoodle({ className = "" }: MusicNoteDoodleProps): ReactNode {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={`animate-bounce-gentle ${className}`}
      aria-hidden="true"
    >
      <path
        d="M9 18V5l12-2v13"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="text-accent-primary"
      />
      <circle
        cx="6"
        cy="18"
        r="3"
        fill="currentColor"
        className="text-accent-primary"
      />
      <circle
        cx="18"
        cy="16"
        r="3"
        fill="currentColor"
        className="text-accent-primary"
      />
    </svg>
  );
}
```

**Step 2: Create LoadingDotsDoodle component**

```typescript
// packages/web/src/components/doodles/LoadingDotsDoodle.tsx
import type { ReactNode } from "react";

interface LoadingDotsDoodleProps {
  className?: string;
}

export function LoadingDotsDoodle({ className = "" }: LoadingDotsDoodleProps): ReactNode {
  return (
    <div className={`flex items-center gap-1 ${className}`} aria-hidden="true">
      <span className="h-2 w-2 animate-bounce rounded-full bg-accent-primary [animation-delay:-0.3s]" />
      <span className="h-2 w-2 animate-bounce rounded-full bg-accent-primary [animation-delay:-0.15s]" />
      <span className="h-2 w-2 animate-bounce rounded-full bg-accent-primary" />
    </div>
  );
}
```

**Step 3: Add CSS animations to app.css**

```css
/* packages/web/src/styles/app.css - add after existing animations */

/* Gentle bounce for doodles */
@keyframes bounce-gentle {
  0%, 100% {
    transform: translateY(0);
  }
  50% {
    transform: translateY(-4px);
  }
}

.animate-bounce-gentle {
  animation: bounce-gentle 2s ease-in-out infinite;
}

/* Floating animation for background elements */
@keyframes float {
  0%, 100% {
    transform: translateY(0) rotate(0deg);
  }
  33% {
    transform: translateY(-10px) rotate(2deg);
  }
  66% {
    transform: translateY(-5px) rotate(-1deg);
  }
}

.animate-float {
  animation: float 6s ease-in-out infinite;
}

/* Pulse scale for emphasis */
@keyframes pulse-scale {
  0%, 100% {
    transform: scale(1);
  }
  50% {
    transform: scale(1.05);
  }
}

.animate-pulse-scale {
  animation: pulse-scale 2s ease-in-out infinite;
}
```

**Step 4: Create index export for doodles**

```typescript
// packages/web/src/components/doodles/index.ts
export { LoadingDotsDoodle } from "./LoadingDotsDoodle.js";
export { MusicNoteDoodle } from "./MusicNoteDoodle.js";
```

**Step 5: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 6: Commit**

```bash
git add packages/web/src/components/doodles/ packages/web/src/styles/app.css
git commit -m "feat(web): add CSS/SVG animated doodle components"
```

---

## Task 4: Add Empty State Doodle to Playlist Queue

**Files:**
- Modify: `packages/web/src/components/PlaylistQueueSection.tsx`

**Step 1: Read current file**

Read: `packages/web/src/components/PlaylistQueueSection.tsx`

**Step 2: Find empty state rendering**

Look for the empty queue state (likely when `data.songs.length === 0` or similar).

**Step 3: Add Doodle to empty state**

```typescript
// Add import at top
import { Doodle } from "./Doodle.js";

// In the empty state JSX, replace or enhance:
// Before:
// <p className="text-text-muted">No songs in the queue yet</p>

// After:
<div className="flex flex-col items-center gap-4 py-8">
  <Doodle name="coffee-sip" size={120} />
  <p className="text-text-muted">No songs in the queue yet</p>
  <p className="text-sm text-text-secondary">Time to add some tunes!</p>
</div>
```

**Step 4: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 5: Commit**

```bash
git add packages/web/src/components/PlaylistQueueSection.tsx
git commit -m "feat(web): add coffee sip doodle to empty queue state"
```

---

## Task 5: Add Doodle to Error Fallback

**Files:**
- Modify: `packages/web/src/components/RouteErrorFallback.tsx`

**Step 1: Read current file**

Read: `packages/web/src/components/RouteErrorFallback.tsx`

**Step 2: Add Doodle to error state**

```typescript
// Add import at top
import { Doodle } from "./Doodle.js";

// In the error display JSX, add:
<div className="flex flex-col items-center gap-4">
  <Doodle name="sad-headphone" size={100} />
  <h2 className="text-xl font-medium text-text-primary">Something went wrong</h2>
</div>
```

**Step 3: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 4: Commit**

```bash
git add packages/web/src/components/RouteErrorFallback.tsx
git commit -m "feat(web): add sad headphone doodle to error fallback"
```

---

## Task 6: Add Success Doodle to Add Song Flow

**Files:**
- Modify: `packages/web/src/components/AddSongSection.tsx`

**Step 1: Read current file**

Read: `packages/web/src/components/AddSongSection.tsx`

**Step 2: Find success state**

Look for where the success message is shown after adding a song.

**Step 3: Add confetti doodle to success state**

```typescript
// Add import at top
import { Doodle } from "./Doodle.js";

// In success state JSX:
<div className="flex flex-col items-center gap-3 py-4">
  <Doodle name="confetti-burst" size={150} loop={false} />
  <p className="text-text-primary font-medium">Song added successfully!</p>
</div>
```

**Step 4: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 5: Commit**

```bash
git add packages/web/src/components/AddSongSection.tsx
git commit -m "feat(web): add confetti burst doodle to add song success"
```

---

## Task 7: Add Loading Doodles

**Files:**
- Modify: `packages/web/src/components/Skeleton.tsx`
- Modify: `packages/web/src/routes/_app.tsx`

**Step 1: Read Skeleton component**

Read: `packages/web/src/components/Skeleton.tsx`

**Step 2: Add loading doodle variant**

```typescript
// Add import
import { LoadingDotsDoodle } from "./doodles/LoadingDotsDoodle.js";

// Add new component or variant:
export function SkeletonWithDoodle(): ReactNode {
  return (
    <div className="flex flex-col items-center gap-4 py-8">
      <LoadingDotsDoodle />
      <Skeleton />
    </div>
  );
}
```

**Step 3: Update PagePending in _app.tsx**

Read: `packages/web/src/routes/_app.tsx`

Look for `PagePending` component and enhance with doodle:

```typescript
import { MusicNoteDoodle } from "../components/doodles/MusicNoteDoodle.js";

// In PagePending:
<div className="flex flex-col items-center justify-center py-12">
  <MusicNoteDoodle className="h-16 w-16 text-accent-primary animate-bounce-gentle" />
  <p className="mt-4 text-text-secondary">Loading...</p>
</div>
```

**Step 4: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 5: Commit**

```bash
git add packages/web/src/components/Skeleton.tsx packages/web/src/routes/_app.tsx
git commit -m "feat(web): add loading doodles to skeleton and pending states"
```

---

## Task 8: Add Floating Notes to Login Page

**Files:**
- Modify: `packages/web/src/routes/login.tsx`

**Step 1: Read current file**

Read: `packages/web/src/routes/login.tsx`

**Step 2: Add floating background doodles**

```typescript
// Add imports
import { MusicNoteDoodle } from "../components/doodles/MusicNoteDoodle.js";

// Add decorative background elements:
<div className="relative overflow-hidden">
  {/* Floating notes in background */}
  <div className="pointer-events-none absolute inset-0 overflow-hidden">
    <MusicNoteDoodle className="absolute top-20 left-10 h-8 w-8 text-accent-secondary/30 animate-float" />
    <MusicNoteDoodle className="absolute top-40 right-20 h-12 w-12 text-accent-primary/20 animate-float [animation-delay:-2s]" />
    <MusicNoteDoodle className="absolute bottom-32 left-1/4 h-6 w-6 text-accent-secondary/25 animate-float [animation-delay:-4s]" />
  </div>

  {/* Existing login content */}
</div>
```

**Step 3: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 4: Commit**

```bash
git add packages/web/src/routes/login.tsx
git commit -m "feat(web): add floating music notes to login page"
```

---

## Task 9: Download Lottie JSON Files

**Files:**
- Create: `packages/web/public/lottie/coffee-sip.json`
- Create: `packages/web/public/lottie/music-note-dance.json`
- Create: `packages/web/public/lottie/sad-headphone.json`
- Create: `packages/web/public/lottie/confetti-burst.json`

**Step 1: Download free Lottie animations**

From LottieFiles free tier, download these animations:
- Coffee sipping character
- Dancing music notes
- Sad/broken headphones
- Confetti burst celebration

Place them in `packages/web/public/lottie/` directory.

**Note:** Since we cannot download files directly, manually download from:
- https://lottiefiles.com/free-animations/coffee
- https://lottiefiles.com/free-animations/music
- https://lottiefiles.com/free-animations/confetti

**Step 2: Verify files exist**

Run: `ls -la packages/web/public/lottie/`
Expected: All 4 JSON files present

**Step 3: Commit**

```bash
git add packages/web/public/lottie/
git commit -m "feat(web): add Lottie animation JSON files"
```

---

## Task 10: Add Reduced Motion Support

**Files:**
- Modify: `packages/web/src/components/Doodle.tsx`
- Modify: `packages/web/src/styles/app.css`

**Step 1: Update Doodle component for reduced motion**

```typescript
// packages/web/src/components/Doodle.tsx
import { useReducedMotion } from "../hooks/useReducedMotion.js"; // or create inline

// Add hook at top of component:
const prefersReducedMotion = useReducedMotion();

// Update Lottie props:
const lottieProps: LottieComponentProps = {
  path: config.src,
  loop: prefersReducedMotion ? false : loop,
  autoplay: prefersReducedMotion ? false : autoplay,
  // ...
};
```

**Step 2: Create useReducedMotion hook**

```typescript
// packages/web/src/hooks/useReducedMotion.ts
import { useEffect, useState } from "react";

export function useReducedMotion(): boolean {
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

  useEffect(() => {
    const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    setPrefersReducedMotion(mediaQuery.matches);

    const handler = (event: MediaQueryListEvent): void => {
      setPrefersReducedMotion(event.matches);
    };

    mediaQuery.addEventListener("change", handler);
    return () => mediaQuery.removeEventListener("change", handler);
  }, []);

  return prefersReducedMotion;
}
```

**Step 3: Update CSS for reduced motion**

```css
/* packages/web/src/styles/app.css - add at end */

@media (prefers-reduced-motion: reduce) {
  .animate-bounce-gentle,
  .animate-float,
  .animate-pulse-scale {
    animation: none;
  }
}
```

**Step 4: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 5: Commit**

```bash
git add packages/web/src/components/Doodle.tsx packages/web/src/hooks/useReducedMotion.ts packages/web/src/styles/app.css
git commit -m "feat(web): add reduced motion support for doodles"
```

---

## Task 11: Final Integration Test

**Files:**
- All modified files

**Step 1: Run all tests**

Run: `pnpm test:web`
Expected: All tests pass

**Step 2: Type-check all packages**

Run: `pnpm -r typecheck`
Expected: No errors

**Step 3: Lint check**

Run: `pnpm lint`
Expected: No errors

**Step 4: Dev server smoke test**

Run: `pnpm dev` (in separate terminal)
Visit: https://127.0.0.1:3000
Verify:
- Empty queue shows coffee doodle
- Loading states show music notes
- Error states work (can force by blocking network)

**Step 5: Final commit**

```bash
git commit -m "feat(web): integrate doodle animations throughout UI

- Add Doodle component with Lottie and CSS/SVG support
- Add empty state coffee sip animation
- Add error state sad headphone animation
- Add success confetti burst animation
- Add loading music note animations
- Add floating notes to login page
- Support reduced motion preferences"
```

---

## Summary

This implementation adds playful doodle animations throughout the SilentiumFM app:

1. **Lottie animations** for complex character doodles (coffee bean, headphones, confetti)
2. **CSS/SVG animations** for simple UI accents (bouncing notes, loading dots)
3. **Consistent API** via the `Doodle` component
4. **Accessibility** with reduced motion support
5. **Placement** across empty states, loading, errors, success, and decorative backgrounds

All animations respect the existing terracotta color theme and warm minimal aesthetic.
