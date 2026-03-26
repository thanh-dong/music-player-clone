# Task 45 — Fix All Critical Issues

**Phase:** 6 — Hardening
**Depends on:** —
**Branch:** `fix/45-critical-issues`

---

## Goal

Fix all 10 critical issues identified in `issue-tracker.md` in a single branch. Issues span stability (error boundaries, race conditions, socket error handling), design system compliance (hardcoded colors), and accessibility (ARIA combobox pattern). None of the fixes are interdependent, so they can be implemented in any order.

---

## C1 — Missing Error Boundary (`__root.tsx`)

Add a React `ErrorBoundary` class component that wraps `<Outlet />` in `RootComponent`. The fallback is a styled full-page error using design system tokens: `bg-page-bg`, centered error icon, heading ("Something went wrong"), message ("An unexpected error occurred. Please reload the page."), and a "Reload Page" `<button>` that calls `window.location.reload()`. The boundary catches render errors and calls `console.error`.

**File:** `packages/web/src/routes/__root.tsx`

---

## C2 — Auth Race Condition / No Loading State (`__root.tsx`)

Add a `pendingComponent` to the root route config (alongside `beforeLoad` and `component`). The pending component renders a centered full-screen spinner using the design system. This prevents flash-of-unauthenticated content while `getAuthUser()` resolves.

**File:** `packages/web/src/routes/__root.tsx`

---

## C3 — OAuth Error Handling Gap (`auth/callback.tsx`)

In the `catch` block, inspect the error to determine a code:
- Network/timeout → `error=network_error`
- Default → `error=auth_failed`

Redirect to `/login?error=<code>` instead of bare `/login`.

On the login page, read `useSearch({ from: "/login" })` to get `error`, and display an inline error banner above the login button when present. Map codes to human-readable messages:
- `auth_failed` → "Login failed. Please try again."
- `network_error` → "Network error during login. Check your connection."

**Files:**
- `packages/web/src/routes/auth/callback.tsx`
- `packages/web/src/routes/login.tsx`

---

## C4 — Missing Server Function Error Handling (`lib/internal-api.ts`)

Improve error handling in the `callInternalApi` function:
1. Wrap `res.json()` in a try/catch — if parse fails, throw `Error("Internal API error (status ${res.status})")`.
2. Distinguish `AbortError` from network errors: `if (err.name === "AbortError") throw new Error("Request timed out")`.
3. Attach `status` to thrown errors for callers to inspect: `Object.assign(err, { status: res.status })`.

**File:** `packages/web/src/lib/internal-api.ts`

---

## C5 — Race Condition in Vote Toggle (`PlaylistQueueSection.tsx`)

Disable the vote button while `voteMutation.isPending` is `true`. Since TanStack Mutation exposes `isPending` per mutation instance, add `disabled={voteMutation.isPending}` to the vote toggle button. No new state needed.

**File:** `packages/web/src/components/PlaylistQueueSection.tsx` (lines ~47-76)

---

## C6 — Socket.IO Missing Error Handlers (`lib/socket.ts`)

After the socket is created, add three event listeners:

```ts
socket.on("connect_error", (err) => {
  console.error("[socket] connect_error:", err.message);
});

socket.on("disconnect", (reason) => {
  console.warn("[socket] disconnected:", reason);
});

socket.io.on("reconnect_failed", () => {
  console.error("[socket] reconnect failed after all attempts");
});
```

**File:** `packages/web/src/lib/socket.ts`

---

## C7 — Hardcoded RGBA in Login (`login.tsx`)

Add a CSS variable to `app.css`:
```css
--gradient-page-bg-overlay: linear-gradient(
  to bottom,
  color-mix(in srgb, var(--color-page-bg) 0%, transparent) 0%,
  color-mix(in srgb, var(--color-page-bg) 67%, transparent) 65%,
  color-mix(in srgb, var(--color-page-bg) 93%, transparent) 100%
);
```

Replace the inline `rgba(18,18,18,...)` gradient with `var(--gradient-page-bg-overlay)`.

**Files:**
- `packages/web/src/styles/app.css`
- `packages/web/src/routes/login.tsx`

---

## C8 — Hardcoded Colors in AudioPlayer (`AudioPlayer.tsx`)

Replace Tailwind arbitrary color utilities with design system tokens:

| Current | Replacement |
|---------|------------|
| `bg-black/40` | `bg-overlay` |
| `bg-black/50` | `bg-overlay` |
| `bg-black/60` | `bg-overlay` |
| `text-white` | `text-text-primary` |
| `text-white/80` | `text-text-secondary` |
| `text-white/60` | `text-text-muted` |
| `text-red-400` | `text-red-accent` |
| `bg-white/20` (progress track) | `bg-border` |

**File:** `packages/web/src/components/AudioPlayer.tsx`

---

## C9 — Hardcoded Colors in DemoBanner (`DemoBanner.tsx`)

Replace amber Tailwind classes with design system equivalents:

| Current | Replacement |
|---------|------------|
| `bg-amber-500` | `bg-yellow-accent` |
| `text-amber-950` | `text-page-bg` |
| `bg-amber-700` | `bg-orange-accent` |
| `hover:bg-amber-800` | `hover:opacity-90` |

**File:** `packages/web/src/components/DemoBanner.tsx`

---

## C10 — Missing ARIA Attributes (`AddSongSection.tsx`)

Apply the ARIA combobox pattern to the search input + dropdown:

**Input element:**
- `role="combobox"`
- `aria-expanded={isDropdownOpen}`
- `aria-controls="song-search-listbox"`
- `aria-haspopup="listbox"`
- `aria-autocomplete="list"`

**Dropdown `<div>`:**
- `id="song-search-listbox"`
- `role="listbox"`
- `aria-label="Search results"`

**Each result `<button>` inside `<li>`:**
- `role="option"`
- `aria-selected={false}`

**Loading state `<div>`:**
- `aria-live="polite"`
- `aria-label="Searching..."`

**File:** `packages/web/src/components/AddSongSection.tsx`

---

## Acceptance Criteria

- [ ] `ErrorBoundary` wraps the root outlet; crashing a child component shows the styled fallback UI
- [ ] Root route has `pendingComponent` that shows a spinner during `beforeLoad`
- [ ] OAuth errors redirect to `/login?error=<code>` and login page shows matching error message
- [ ] `callInternalApi` handles JSON parse failures, timeout errors, and includes HTTP status in thrown errors
- [ ] Vote button is disabled while `voteMutation.isPending === true`
- [ ] Socket module attaches `connect_error`, `disconnect`, and `reconnect_failed` handlers
- [ ] Login page gradient uses `var(--gradient-page-bg-overlay)` from `app.css`
- [ ] AudioPlayer uses design system tokens instead of hardcoded black/white/red colors
- [ ] DemoBanner uses `yellow-accent`/`orange-accent`/`page-bg` instead of amber Tailwind classes
- [ ] Search input has `role="combobox"`, `aria-expanded`, `aria-controls`; dropdown has `role="listbox"`; results have `role="option"`
- [ ] `pnpm -r typecheck` passes
- [ ] `pnpm lint` passes
