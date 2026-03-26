# Fix All Critical Issues — Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** Fix all 10 critical issues from `issue-tracker.md` — global error boundary, auth loading state, OAuth error messaging, API error handling, vote race condition, socket error handlers, hardcoded gradient, hardcoded audio player colors, hardcoded demo banner colors, and missing ARIA combobox attributes.

**Architecture:** All fixes are in `packages/web`. No server-side changes needed. Issues are isolated to different files with no interdependencies. The vote race condition fix threads a new `isVotePending` prop through `PlaylistQueueSection` → `PlaylistQueueRow`.

**Tech Stack:** React 19 (class component for ErrorBoundary), TanStack Router (`pendingComponent`, `useSearch`), TanStack Mutation (`isPending`), Socket.IO client, Tailwind v4 CSS custom properties.

---

## Task 1: Global Error Boundary (C1)

**Files:**
- Modify: `packages/web/src/routes/__root.tsx`

### Step 1: Read the current file

Already read — see below for full replacement.

### Step 2: Add `ErrorBoundary` class component and wrap `<Outlet />`

Add a `Component` import for React, then a class `ErrorBoundary` above `RootComponent`. Wrap `<Outlet />` with `<ErrorBoundary>`.

The complete updated `__root.tsx`:

```typescript
import type { AuthUser } from "@music-player/shared";
import { QueryClientProvider } from "@tanstack/react-query";
import { createRootRouteWithContext, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import { Component, type ReactNode } from "react";
import { getAuthUser } from "../lib/auth.js";
import { createQueryClient } from "../lib/query-client.js";
import "../styles/app.css";

const queryClient = createQueryClient();

export interface RouterContext {
  user: AuthUser | null;
}

// ─── Error Boundary ──────────────────────────────────────────────────────────

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class ErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false, message: "" };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const message = error instanceof Error ? error.message : "Unknown error";
    return { hasError: true, message };
  }

  override componentDidCatch(error: unknown, info: { componentStack: string }): void {
    console.error("[ErrorBoundary] Uncaught error:", error, info.componentStack);
  }

  override render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-page-bg px-4 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-red-accent/10">
            <span className="text-2xl text-red-accent">!</span>
          </div>
          <h1 className="text-xl font-semibold text-text-primary">Something went wrong</h1>
          <p className="max-w-sm text-sm text-text-secondary">
            An unexpected error occurred. Please reload the page.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-2 rounded-lg bg-green-accent px-5 py-2 text-sm font-semibold text-page-bg transition-colors hover:bg-green-hover"
          >
            Reload Page
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

// ─── Root pending (loading) component ────────────────────────────────────────

function RootPending(): ReactNode {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-page-bg">
      <div className="h-8 w-8 animate-spin rounded-full border-2 border-green-accent border-t-transparent" />
    </div>
  );
}

// ─── Route ───────────────────────────────────────────────────────────────────

export const Route = createRootRouteWithContext<RouterContext>()({
  beforeLoad: async () => {
    const user = await getAuthUser();
    return { user };
  },
  pendingComponent: RootPending,
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "SilentiumFM" },
    ],
    links: [
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;600;700&display=swap",
      },
      { rel: "icon", type: "image/svg+xml", href: "/favicon.svg" },
    ],
  }),
  component: RootComponent,
});

function RootComponent(): ReactNode {
  return (
    <QueryClientProvider client={queryClient}>
      <RootDocument>
        <ErrorBoundary>
          <Outlet />
        </ErrorBoundary>
      </RootDocument>
    </QueryClientProvider>
  );
}

interface RootDocumentProps {
  children: ReactNode;
}

function RootDocument({ children }: Readonly<RootDocumentProps>): ReactNode {
  return (
    <html lang="en">
      <head suppressHydrationWarning>
        <HeadContent />
      </head>
      <body className="bg-page-bg antialiased" suppressHydrationWarning>
        {children}
        <Scripts />
      </body>
    </html>
  );
}
```

### Step 3: Type-check and lint

```bash
pnpm -r typecheck && pnpm lint
```

Expected: No errors.

### Step 4: Commit

```bash
git add packages/web/src/routes/__root.tsx
git commit -m "fix(C1,C2): add global error boundary and auth pending spinner to root"
```

---

## Task 2: OAuth Error Handling (C3)

**Files:**
- Modify: `packages/web/src/routes/auth/callback.tsx`
- Modify: `packages/web/src/routes/login.tsx`

### Step 1: Update `auth/callback.tsx` to pass error codes

Replace the `catch` block to detect error type and redirect with a `?error=` param:

```typescript
import { createFileRoute, redirect } from "@tanstack/react-router";
import { exchangeOAuthCode } from "../../lib/auth.js";

export const Route = createFileRoute("/auth/callback")({
  beforeLoad: async ({ location }) => {
    const search = location.search as unknown as Record<string, string | undefined>;
    const code = search.code;
    const state = search.state;

    if (!code || !state) {
      throw redirect({ to: "/login", search: { error: "auth_failed" }, statusCode: 302 });
    }

    try {
      await exchangeOAuthCode({ data: { code, state } });
    } catch (err) {
      console.error("[auth/callback] exchangeOAuthCode failed:", err);
      const isNetworkError =
        err instanceof TypeError && err.message.toLowerCase().includes("fetch");
      const errorCode = isNetworkError ? "network_error" : "auth_failed";
      throw redirect({ to: "/login", search: { error: errorCode }, statusCode: 302 });
    }

    throw redirect({ to: "/", statusCode: 302 });
  },
});
```

### Step 2: Update `login.tsx` to display the error banner

Add `useSearch` to read `?error=` and display an inline banner. The login page needs a `validateSearch` to type the search params, and the `LoginPage` component reads it:

```typescript
import { createFileRoute, redirect, useSearch } from "@tanstack/react-router";
import { AlertCircle, Radio, Slack } from "lucide-react";
import type { ReactNode } from "react";
import { z } from "zod";

const loginSearchSchema = z.object({
  error: z.enum(["auth_failed", "network_error"]).optional(),
});

const errorMessages: Record<string, string> = {
  auth_failed: "Login failed. Please try again.",
  network_error: "Network error during login. Check your connection.",
};

export const Route = createFileRoute("/login")({
  validateSearch: loginSearchSchema,
  beforeLoad: ({ context }) => {
    if (context.user) {
      throw redirect({ to: "/" });
    }
  },
  component: LoginPage,
});

function LoginPage(): ReactNode {
  const { error } = useSearch({ from: "/login" });
  return (
    <div className="flex min-h-dvh w-full bg-page-bg">
      <LeftPanel />
      <RightPanel error={error} />
    </div>
  );
}

function LeftPanel(): ReactNode {
  return (
    <div
      className="relative hidden w-[720px] shrink-0 lg:flex flex-col justify-end p-12"
      style={{
        backgroundImage: "url('/images/login-bg.png')",
        backgroundSize: "cover",
        backgroundPosition: "center",
      }}
    >
      {/* Gradient overlay — C7 fix: uses CSS variable instead of hardcoded rgba */}
      <div
        className="absolute inset-0"
        style={{ background: "var(--gradient-page-bg-overlay)" }}
      />
      {/* Brand content */}
      <div className="relative z-10 flex flex-col gap-4">
        <div className="flex items-center gap-2.5">
          <Radio className="text-green-accent" size={32} strokeWidth={2} />
          <span className="font-jakarta text-text-primary text-[28px] font-bold leading-none">
            SilentiumFM
          </span>
        </div>
        <p className="font-jakarta text-text-secondary text-xl font-normal leading-relaxed">
          Your office jukebox.
          <br />
          Vote. Queue. Vibe together.
        </p>
      </div>
    </div>
  );
}

interface RightPanelProps {
  error?: string;
}

function RightPanel({ error }: RightPanelProps): ReactNode {
  return (
    <div className="flex flex-1 items-center justify-center bg-surface px-6 py-8 sm:px-12 md:px-20 md:py-12">
      <div className="flex w-full max-w-[360px] flex-col items-center gap-6 sm:gap-8">
        <WelcomeGroup />
        {error && (
          <div className="flex w-full items-start gap-2 rounded-lg border border-red-accent/20 bg-red-accent/10 px-3 py-2.5">
            <AlertCircle size={15} className="mt-0.5 shrink-0 text-red-accent" />
            <p className="text-sm text-red-accent">
              {errorMessages[error] ?? "Login failed. Please try again."}
            </p>
          </div>
        )}
        <SlackButton href="/auth/slack" />
        {import.meta.env.DEV && <DevLoginButton />}
      </div>
    </div>
  );
}

function WelcomeGroup(): ReactNode {
  return (
    <div className="flex w-full flex-col items-center gap-2">
      <h1 className="font-jakarta text-text-primary text-[32px] font-bold leading-tight">
        Welcome back
      </h1>
      <p className="font-jakarta text-text-secondary text-sm font-normal">
        Sign in to continue to SilentiumFM
      </p>
    </div>
  );
}

interface SlackButtonProps {
  href: string;
}

function SlackButton({ href }: SlackButtonProps): ReactNode {
  return (
    <a
      href={href}
      className="focus-ring flex w-full h-[52px] cursor-pointer items-center justify-center gap-3 rounded-xl bg-green-accent transition-colors duration-200 hover:bg-green-hover"
    >
      <Slack size={22} color="var(--color-page-bg)" strokeWidth={2} />
      <span className="font-jakarta text-page-bg text-base font-semibold">Sign in with Slack</span>
    </a>
  );
}

function DevLoginButton(): ReactNode {
  return (
    <a
      href="/auth/dev-login"
      className="focus-ring flex w-full h-[44px] cursor-pointer items-center justify-center gap-2 rounded-lg border border-text-muted/30 bg-surface transition-colors duration-200 hover:bg-surface-hover"
    >
      <span className="font-jakarta text-text-secondary text-sm font-medium">
        Dev Login (Skip Slack)
      </span>
    </a>
  );
}
```

**Note:** This also applies the C7 fix (gradient CSS variable) in `LeftPanel` — the `--gradient-page-bg-overlay` variable will be added in Task 5.

### Step 3: Type-check and lint

```bash
pnpm -r typecheck && pnpm lint
```

Expected: No errors.

### Step 4: Commit

```bash
git add packages/web/src/routes/auth/callback.tsx packages/web/src/routes/login.tsx
git commit -m "fix(C3,C7): pass OAuth error codes to login page and fix hardcoded gradient"
```

---

## Task 3: Internal API Error Handling (C4)

**Files:**
- Modify: `packages/web/src/lib/internal-api.ts`

### Step 1: Rewrite `forwardToServer` with robust error handling

The full updated file:

```typescript
// Server-only helper. Must only be called from within createServerFn handlers.
// Never import this file from client components directly.

const SERVER_URL = process.env.SERVER_INTERNAL_URL || "http://localhost:3001";

function getSecret(): string {
  const value = process.env.INTERNAL_API_SECRET;
  if (!value) throw new Error("INTERNAL_API_SECRET environment variable is required");
  return value;
}

export async function forwardToServer<T>(
  path: string,
  body: unknown,
  options?: { timeoutMs?: number },
): Promise<T> {
  const timeoutMs = options?.timeoutMs ?? 60_000;

  let res: Response;
  try {
    res = await fetch(`${SERVER_URL}/internal${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Internal-Secret": getSecret(),
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    if (err instanceof Error && err.name === "TimeoutError") {
      throw new Error(`Request to ${path} timed out after ${timeoutMs}ms`);
    }
    throw err;
  }

  if (!res.ok) {
    let errorMessage = `Internal API error (status ${res.status})`;
    try {
      const errorBody = (await res.json()) as { error?: string; message?: string };
      if (errorBody.error || errorBody.message) {
        errorMessage = errorBody.error ?? errorBody.message ?? errorMessage;
      }
    } catch {
      // Response body is not JSON — keep the status-based message
    }
    const err = new Error(errorMessage);
    Object.assign(err, { status: res.status });
    throw err;
  }

  const json = (await res.json()) as { success: true; data: T };
  return json.data;
}
```

### Step 2: Type-check and lint

```bash
pnpm -r typecheck && pnpm lint
```

Expected: No errors.

### Step 3: Commit

```bash
git add packages/web/src/lib/internal-api.ts
git commit -m "fix(C4): improve internal API error handling with timeout and JSON parse safety"
```

---

## Task 4: Vote Race Condition (C5)

**Files:**
- Modify: `packages/web/src/components/PlaylistQueueSection.tsx`
- Modify: `packages/web/src/components/PlaylistQueueRow.tsx`

### Step 1: Add `isVotePending` prop to `PlaylistQueueRowProps`

In `PlaylistQueueRow.tsx`, add the new prop to the interface and pass it to `voteDisabled`:

**In the `PlaylistQueueRowProps` interface** (after `isPlayPending: boolean;`):
```typescript
isVotePending: boolean;
```

**In the destructured params** (after `isPlayPending,`):
```typescript
isVotePending,
```

**Update `voteDisabled`** (line ~54):
```typescript
const voteDisabled = isOwnSong || isVotePending;
```

### Step 2: Pass `isVotePending` from `PlaylistQueueSection`

In `PlaylistQueueSection.tsx`, pass `isVotePending={voteMutation.isPending}` to every `<PlaylistQueueRow>` usage (there are 3 — now-playing row, reorder mode rows, and normal queue rows):

```typescript
// All three <PlaylistQueueRow> uses — add this prop:
isVotePending={voteMutation.isPending}
```

### Step 3: Type-check and lint

```bash
pnpm -r typecheck && pnpm lint
```

Expected: No errors.

### Step 4: Commit

```bash
git add packages/web/src/components/PlaylistQueueSection.tsx packages/web/src/components/PlaylistQueueRow.tsx
git commit -m "fix(C5): disable vote button while mutation is pending to prevent race condition"
```

---

## Task 5: Socket.IO Error Handlers + CSS Gradient Variable (C6, C7)

**Files:**
- Modify: `packages/web/src/lib/socket.ts`
- Modify: `packages/web/src/styles/app.css`

### Step 1: Add error handlers to `socket.ts`

Full updated file:

```typescript
import type { SocketEventMap } from "@music-player/shared";
import { io, type Socket } from "socket.io-client";

// Connect to same origin — the dev server proxies /socket.io to the API server.
// In production, configure a reverse proxy for /socket.io instead.
export const socket: Socket<SocketEventMap> = io({ autoConnect: true });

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

### Step 2: Add `--gradient-page-bg-overlay` to `app.css`

Add the new custom property inside the `@theme` block (after `--font-jakarta`):

```css
@theme {
  /* ... existing tokens ... */
  --font-jakarta: "Plus Jakarta Sans", sans-serif;
  --gradient-page-bg-overlay: linear-gradient(
    to bottom,
    color-mix(in srgb, var(--color-page-bg) 0%, transparent) 0%,
    color-mix(in srgb, var(--color-page-bg) 67%, transparent) 65%,
    color-mix(in srgb, var(--color-page-bg) 93%, transparent) 100%
  );
}
```

**Note:** The `login.tsx` already references `var(--gradient-page-bg-overlay)` after Task 2. This step makes the variable available.

### Step 3: Type-check and lint

```bash
pnpm -r typecheck && pnpm lint
```

Expected: No errors.

### Step 4: Commit

```bash
git add packages/web/src/lib/socket.ts packages/web/src/styles/app.css
git commit -m "fix(C6,C7): add socket error handlers and gradient CSS variable"
```

---

## Task 6: AudioPlayer Design System Colors (C8)

**Files:**
- Modify: `packages/web/src/components/AudioPlayer.tsx`

### Step 1: Replace all hardcoded color utilities

Full updated `AudioPlayer.tsx`:

```typescript
import type { NowPlaying } from "@music-player/shared";
import { Loader2, Play, Volume2, VolumeX } from "lucide-react";
import { type ReactNode, useCallback, useState } from "react";
import { useAudioStream } from "../hooks/useAudioStream.js";
import { youtubeThumbnail } from "../lib/youtube.js";

interface AudioPlayerProps {
  song: NowPlaying;
}

function formatTime(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export function AudioPlayer({ song }: AudioPlayerProps): ReactNode {
  const { streamState, currentTime, error, setVolume, startListening } = useAudioStream(song);
  const [volume, setVolumeState] = useState(0.8);
  const [isMuted, setIsMuted] = useState(false);

  const thumbnailUrl = song.thumbnail_url ?? youtubeThumbnail(song.youtube_id);

  const handleVolumeChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const newVolume = Number.parseFloat(e.target.value);
      setVolumeState(newVolume);
      setVolume(newVolume);
      if (newVolume > 0) setIsMuted(false);
    },
    [setVolume],
  );

  const toggleMute = useCallback(() => {
    if (isMuted) {
      setVolume(volume);
      setIsMuted(false);
    } else {
      setVolume(0);
      setIsMuted(true);
    }
  }, [isMuted, volume, setVolume]);

  const progress =
    song.duration_seconds && song.duration_seconds > 0
      ? Math.min(currentTime / song.duration_seconds, 1)
      : 0;

  const isPlaying = streamState === "playing";

  return (
    <div className="relative aspect-video w-full overflow-hidden rounded-xl bg-page-bg">
      {/* Thumbnail */}
      <img src={thumbnailUrl} alt={song.title} className="h-full w-full object-cover" />

      {/* Idle state — play button */}
      {streamState === "idle" && (
        <button
          type="button"
          onClick={startListening}
          className="absolute inset-0 flex cursor-pointer items-center justify-center bg-overlay transition-colors hover:bg-overlay/80"
        >
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-green-accent shadow-lg">
            <Play size={28} className="ml-1 text-page-bg" fill="currentColor" />
          </div>
        </button>
      )}

      {/* Buffering overlay */}
      {streamState === "buffering" && (
        <div className="absolute inset-0 flex items-center justify-center bg-overlay">
          <div className="flex flex-col items-center gap-2">
            <Loader2 className="h-8 w-8 animate-spin text-text-primary" />
            <span className="text-xs text-text-secondary">Buffering...</span>
          </div>
        </div>
      )}

      {/* Error overlay */}
      {streamState === "error" && (
        <div className="absolute inset-0 flex items-center justify-center bg-overlay">
          <div className="flex flex-col items-center gap-2 px-4 text-center">
            <span className="text-sm font-medium text-red-accent">Playback Error</span>
            <span className="text-xs text-text-muted">{error}</span>
          </div>
        </div>
      )}

      {/* Bottom controls bar */}
      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-overlay to-transparent px-3 pb-2 pt-8">
        {/* Progress bar */}
        <div className="mb-2 h-1 w-full overflow-hidden rounded-full bg-border">
          <div
            className="h-full rounded-full bg-green-accent transition-all duration-300"
            style={{ width: `${progress * 100}%` }}
          />
        </div>

        {/* Time and volume */}
        <div className="flex items-center justify-between">
          <span className="text-[11px] tabular-nums text-text-muted">
            {isPlaying ? formatTime(currentTime) : "0:00"}
            {song.duration_seconds ? ` / ${formatTime(song.duration_seconds)}` : ""}
          </span>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleMute}
              className="text-text-muted transition-colors hover:text-text-primary"
            >
              {isMuted || volume === 0 ? (
                <VolumeX className="h-4 w-4" />
              ) : (
                <Volume2 className="h-4 w-4" />
              )}
            </button>
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={isMuted ? 0 : volume}
              onChange={handleVolumeChange}
              className="h-1 w-16 cursor-pointer accent-green-accent"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
```

**Token mapping applied:**
- `bg-black` → `bg-page-bg` (thumbnail fallback background)
- `bg-black/40`, `bg-black/50`, `bg-black/60` → `bg-overlay` (design token `rgba(0,0,0,0.7)`)
- `hover:bg-black/50` → `hover:bg-overlay/80`
- `text-white` → `text-text-primary`
- `text-white/80` → `text-text-secondary`
- `text-white/60`, `text-white/70` → `text-text-muted`
- `text-red-400` → `text-red-accent`
- `bg-white/20` (progress track) → `bg-border`

### Step 2: Type-check and lint

```bash
pnpm -r typecheck && pnpm lint
```

Expected: No errors.

### Step 3: Commit

```bash
git add packages/web/src/components/AudioPlayer.tsx
git commit -m "fix(C8): replace hardcoded colors in AudioPlayer with design system tokens"
```

---

## Task 7: DemoBanner Design System Colors (C9)

**Files:**
- Modify: `packages/web/src/components/DemoBanner.tsx`

### Step 1: Replace amber Tailwind classes with design system tokens

Full updated `DemoBanner.tsx`:

```typescript
import { FlaskConical, Play, X } from "lucide-react";
import type { ReactNode } from "react";
import { useState } from "react";
import { stopDemo } from "../lib/demo.js";
import { useGuidedDemo } from "../lib/guided-demo-context.js";

export function DemoBanner(): ReactNode {
  const { openPicker } = useGuidedDemo();
  const [exiting, setExiting] = useState(false);

  async function handleExit(): Promise<void> {
    setExiting(true);
    try {
      await stopDemo();
      window.location.href = "/";
    } catch {
      setExiting(false);
    }
  }

  return (
    <div className="fixed top-0 right-0 left-0 z-50 flex items-center justify-center gap-2 bg-yellow-accent px-4 py-2">
      <FlaskConical size={16} className="text-page-bg" />
      <span className="text-sm font-semibold text-page-bg">
        Demo Mode — You're using sample data
      </span>
      <button
        type="button"
        onClick={() => openPicker()}
        className="ml-2 inline-flex cursor-pointer items-center gap-1 rounded bg-orange-accent px-2 py-0.5 text-xs font-medium text-text-primary transition-colors hover:opacity-90"
      >
        <Play size={10} />
        Guided Tour
      </button>
      <button
        type="button"
        onClick={handleExit}
        disabled={exiting}
        className="ml-2 inline-flex cursor-pointer items-center gap-1 rounded bg-orange-accent px-2 py-0.5 text-xs font-medium text-text-primary transition-colors hover:opacity-90 disabled:opacity-50"
      >
        <X size={12} />
        {exiting ? "Exiting..." : "Exit Demo"}
      </button>
    </div>
  );
}
```

**Token mapping applied:**
- `bg-amber-500` → `bg-yellow-accent`
- `text-amber-950` → `text-page-bg` (dark text on yellow bg)
- `bg-amber-700` → `bg-orange-accent`
- `hover:bg-amber-800` → `hover:opacity-90`
- `text-white` on buttons → `text-text-primary`

### Step 2: Type-check and lint

```bash
pnpm -r typecheck && pnpm lint
```

Expected: No errors.

### Step 3: Commit

```bash
git add packages/web/src/components/DemoBanner.tsx
git commit -m "fix(C9): replace hardcoded amber colors in DemoBanner with design system tokens"
```

---

## Task 8: ARIA Combobox Attributes (C10)

**Files:**
- Modify: `packages/web/src/components/AddSongSection.tsx`

### Step 1: Locate the search input and dropdown

The input is around line 221 and the dropdown `<div>` is around line 242. Apply ARIA attributes:

**Input element** — add these attributes to the `<input id="youtube-url">`:
```tsx
role="combobox"
aria-expanded={isSearchMode && isDropdownOpen}
aria-controls="song-search-listbox"
aria-haspopup="listbox"
aria-autocomplete="list"
```

**Dropdown `<div>`** — update from:
```tsx
<div className="absolute left-0 right-0 top-[calc(100%+6px)] z-20 max-h-72 overflow-y-auto rounded-lg border border-white/10 bg-surface-elevated shadow-xl">
```
to:
```tsx
<div
  id="song-search-listbox"
  role="listbox"
  aria-label="Search results"
  className="absolute left-0 right-0 top-[calc(100%+6px)] z-20 max-h-72 overflow-y-auto rounded-lg border border-white/10 bg-surface-elevated shadow-xl"
>
```

**Loading state `<div>`** — update from:
```tsx
<div className="flex items-center justify-center px-3 py-3">
```
to:
```tsx
<div
  aria-live="polite"
  aria-label="Searching..."
  className="flex items-center justify-center px-3 py-3"
>
```

**Each result `<button>` inside `<li>`** — add `role="option"` and `aria-selected`:
```tsx
<button
  type="button"
  role="option"
  aria-selected={index === activeResultIndex}
  onClick={() => selectResult(result)}
  className={...}
>
```

### Step 2: Type-check and lint

```bash
pnpm -r typecheck && pnpm lint
```

Expected: No errors.

### Step 3: Commit

```bash
git add packages/web/src/components/AddSongSection.tsx
git commit -m "fix(C10): add ARIA combobox attributes to song search input and dropdown"
```

---

## Task 9: Final Verification

### Step 1: Run full type-check and lint

```bash
pnpm -r typecheck && pnpm lint
```

Expected: All passes.

### Step 2: Run web tests

```bash
pnpm test:web
```

Expected: All pass (no tests directly cover these UI components, but existing tests should not regress).

### Step 3: Manual smoke test checklist

- [ ] Navigate to `/login` — page loads, no console errors
- [ ] Navigate to `/login?error=auth_failed` — red error banner appears with "Login failed. Please try again."
- [ ] Navigate to `/login?error=network_error` — red error banner appears with "Network error during login. Check your connection."
- [ ] On the main app page, rapidly click a vote button — button becomes disabled after first click, only one request fires
- [ ] Check browser console — no `[socket]` errors at startup (connect_error fires only if socket truly fails)
- [ ] DemoBanner (if demo mode) — yellow/orange colors visible, no amber classes
- [ ] AudioPlayer — no hardcoded `black` or `white` classes in rendered DOM (inspect element)
- [ ] Search input in AddSongSection — has `role="combobox"` attribute in DOM (inspect element)

### Step 4: Verify acceptance criteria

- [ ] `ErrorBoundary` wraps root outlet — throw in a child component shows styled fallback
- [ ] Root route has `pendingComponent` spinner
- [ ] OAuth errors redirect to `/login?error=<code>` with matching error message
- [ ] `callInternalApi` handles JSON parse failures, timeouts, includes HTTP status
- [ ] Vote button disabled while `voteMutation.isPending === true`
- [ ] Socket attaches `connect_error`, `disconnect`, `reconnect_failed` handlers
- [ ] Login gradient uses `var(--gradient-page-bg-overlay)`
- [ ] AudioPlayer uses design tokens (no `bg-black`, `text-white`, `text-red-400`)
- [ ] DemoBanner uses `yellow-accent`/`orange-accent`/`page-bg`
- [ ] Search input has `role="combobox"`, `aria-expanded`, `aria-controls`; dropdown has `role="listbox"`; results have `role="option"`
- [ ] `pnpm -r typecheck` passes
- [ ] `pnpm lint` passes
