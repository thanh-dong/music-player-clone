# Jamming List Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** Show who is actively listening to the radio broadcast in a right-side drawer, triggered by a listener count badge in the NowPlayingBar.

**Architecture:** Socket.IO-only tracking with an in-memory Map on the server. Client emits `listener:join` when `streamState === "playing"` and `listener:leave` when it stops. Server deduplicates by `slack_id`, debounces broadcasts, and auto-cleans on disconnect. Zero polling, zero DB writes.

**Tech Stack:** Socket.IO (existing), React state (no TanStack Query), Tailwind CSS, lucide-react icons.

---

### Task 1: Add shared types and Socket.IO events

**Files:**
- Modify: `packages/shared/src/types.ts:378-412`
- Modify: `packages/shared/src/constants.ts` (append)

**Step 1: Add `ListenerInfo` type and new Socket.IO events**

In `packages/shared/src/types.ts`, add the `ListenerInfo` interface before the `SocketEvent` object (before line 378):

```typescript
export interface ListenerInfo {
  slack_id: string;
  display_name: string;
  avatar_url: string | null;
}
```

Add three new entries to the `SocketEvent` object (after `USERS_UPDATED` on line 392):

```typescript
  LISTENER_JOIN: "listener:join",
  LISTENER_LEAVE: "listener:leave",
  LISTENERS_UPDATED: "listeners:updated",
```

Add corresponding entries to `SocketEventMap` (after `USERS_UPDATED` handler on line 411):

```typescript
  [SocketEvent.LISTENER_JOIN]: (info: ListenerInfo) => void;
  [SocketEvent.LISTENER_LEAVE]: () => void;
  [SocketEvent.LISTENERS_UPDATED]: (listeners: ListenerInfo[]) => void;
```

**Step 2: Add constants**

Append to `packages/shared/src/constants.ts` (after line 211):

```typescript
// ── Jamming list ─────────────────────────────────────────────────────
/** Debounce interval for broadcasting listener list updates (ms) */
export const LISTENER_BROADCAST_DEBOUNCE_MS = 500;

/** Max stacked avatars shown in the listener badge */
export const LISTENER_BADGE_MAX_AVATARS = 3;
```

**Step 3: Type-check**

Run: `pnpm -r typecheck`
Expected: No errors

**Step 4: Commit**

```bash
git add packages/shared/src/types.ts packages/shared/src/constants.ts
git commit -m "feat(shared): add ListenerInfo type and listener Socket.IO events"
```

---

### Task 2: Server-side listener tracking module

**Files:**
- Create: `packages/server/src/lib/listener-tracking.ts`

**Step 1: Create the listener tracking module**

Create `packages/server/src/lib/listener-tracking.ts`:

```typescript
import type { ListenerInfo } from "@music-player/shared";
import { LISTENER_BROADCAST_DEBOUNCE_MS, SocketEvent } from "@music-player/shared";
import { io } from "./io.js";

/** Map of socket.id → ListenerInfo for active listeners */
const listenersBySocket = new Map<string, ListenerInfo>();

/** Reverse index: slack_id → Set of socket.ids (for dedup) */
const socketsBySlackId = new Map<string, Set<string>>();

let broadcastTimer: ReturnType<typeof setTimeout> | null = null;

function scheduleBroadcast(): void {
  if (broadcastTimer) return;
  broadcastTimer = setTimeout(() => {
    broadcastTimer = null;
    broadcastListeners();
  }, LISTENER_BROADCAST_DEBOUNCE_MS);
}

function broadcastListeners(): void {
  const unique = getUniqueListeners();
  io.emit(SocketEvent.LISTENERS_UPDATED, unique);
}

/** Returns deduplicated listener list (one entry per slack_id). */
export function getUniqueListeners(): ListenerInfo[] {
  const seen = new Map<string, ListenerInfo>();
  for (const info of listenersBySocket.values()) {
    if (!seen.has(info.slack_id)) {
      seen.set(info.slack_id, info);
    }
  }
  return Array.from(seen.values());
}

export function addListener(socketId: string, info: ListenerInfo): void {
  listenersBySocket.set(socketId, info);

  let sockets = socketsBySlackId.get(info.slack_id);
  if (!sockets) {
    sockets = new Set();
    socketsBySlackId.set(info.slack_id, sockets);
  }
  sockets.add(socketId);

  scheduleBroadcast();
}

export function removeListener(socketId: string): void {
  const info = listenersBySocket.get(socketId);
  if (!info) return;

  listenersBySocket.delete(socketId);

  const sockets = socketsBySlackId.get(info.slack_id);
  if (sockets) {
    sockets.delete(socketId);
    if (sockets.size === 0) {
      socketsBySlackId.delete(info.slack_id);
    }
  }

  scheduleBroadcast();
}

/** Remove all sockets for a given socket.id (called on disconnect). */
export function removeListenerBySocketId(socketId: string): void {
  removeListener(socketId);
}
```

**Step 2: Type-check**

Run: `pnpm -r typecheck`
Expected: No errors

**Step 3: Commit**

```bash
git add packages/server/src/lib/listener-tracking.ts
git commit -m "feat(server): add in-memory listener tracking module"
```

---

### Task 3: Wire listener tracking into Socket.IO connection handler

**Files:**
- Modify: `packages/server/src/lib/io.ts:1-22`

**Step 1: Update the Socket.IO connection handler**

The current `io.ts` file (lines 1-22) needs to:
1. Import the listener tracking functions
2. Import `SocketEvent` (already imported) and `ListenerInfo` type
3. Listen for `listener:join` and `listener:leave` events from clients
4. Clean up on `disconnect`
5. Send current listener list to newly connected sockets

Replace the full file with:

```typescript
import type { ListenerInfo, SocketEventMap } from "@music-player/shared";
import { SocketEvent } from "@music-player/shared";
import { Server } from "socket.io";
import { WEB_APP_URL } from "./config.js";
import {
  addListener,
  getUniqueListeners,
  removeListenerBySocketId,
} from "./listener-tracking.js";
import { getCurrentStreamInfo } from "./stream-session.js";

type ClientToServerEvents = {
  [SocketEvent.LISTENER_JOIN]: (info: ListenerInfo) => void;
  [SocketEvent.LISTENER_LEAVE]: () => void;
};

export const io = new Server<ClientToServerEvents, SocketEventMap>({
  cors: { origin: WEB_APP_URL, credentials: true },
});

io.on("connection", (socket) => {
  const isDemo = socket.handshake.query.demo === "true";
  if (isDemo) {
    void socket.join("demo");
  }

  // Send current stream info so the client knows to open the HTTP audio stream
  const info = getCurrentStreamInfo();
  if (info) {
    socket.emit(SocketEvent.AUDIO_READY, info);
  }

  // Send current listener list to the newly connected client
  if (!isDemo) {
    socket.emit(SocketEvent.LISTENERS_UPDATED, getUniqueListeners());
  }

  // Listener tracking (production only)
  if (!isDemo) {
    socket.on(SocketEvent.LISTENER_JOIN, (listenerInfo: ListenerInfo) => {
      addListener(socket.id, listenerInfo);
    });

    socket.on(SocketEvent.LISTENER_LEAVE, () => {
      removeListenerBySocketId(socket.id);
    });
  }

  socket.on("disconnect", () => {
    removeListenerBySocketId(socket.id);
  });
});
```

**Key changes:**
- Added `ClientToServerEvents` type for type-safe client→server events (the `Server` generic's first param)
- Added listener event handlers inside `io.on("connection")`
- Demo sockets are excluded from listener tracking
- On disconnect, auto-remove the listener
- New connections receive the current listener list immediately

**Step 2: Type-check**

Run: `pnpm -r typecheck`
Expected: No errors

**Step 3: Commit**

```bash
git add packages/server/src/lib/io.ts
git commit -m "feat(server): wire listener tracking into Socket.IO connection handler"
```

---

### Task 4: Client-side `useListeners` hook

**Files:**
- Create: `packages/web/src/hooks/useListeners.ts`

**Step 1: Create the hook**

This hook does two things:
1. Emits `listener:join` / `listener:leave` based on `streamState`
2. Listens for `listeners:updated` from server and stores the list

Create `packages/web/src/hooks/useListeners.ts`:

```typescript
import type { ListenerInfo } from "@music-player/shared";
import { SocketEvent } from "@music-player/shared";
import { useEffect, useRef, useState } from "react";
import { socket } from "../lib/socket.js";

interface UseListenersOptions {
  /** Current audio stream state from useAudioStream */
  streamState: "idle" | "buffering" | "playing" | "paused" | "error";
  /** Current user info to send when joining */
  user: ListenerInfo | null;
  /** Whether in demo mode (skip listener tracking) */
  isDemo: boolean;
}

interface UseListenersReturn {
  /** Current list of unique listeners */
  listeners: ListenerInfo[];
}

const DEBOUNCE_MS = 500;

export function useListeners({
  streamState,
  user,
  isDemo,
}: UseListenersOptions): UseListenersReturn {
  const [listeners, setListeners] = useState<ListenerInfo[]>([]);
  const isJoinedRef = useRef(false);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Listen for server broadcasts
  useEffect(() => {
    if (isDemo) return;

    function onListenersUpdated(updatedListeners: ListenerInfo[]): void {
      setListeners(updatedListeners);
    }

    socket.on(SocketEvent.LISTENERS_UPDATED, onListenersUpdated);
    return () => {
      socket.off(SocketEvent.LISTENERS_UPDATED, onListenersUpdated);
    };
  }, [isDemo]);

  // Emit join/leave based on streamState
  useEffect(() => {
    if (isDemo || !user) return;

    const isPlaying = streamState === "playing";

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }

    if (isPlaying && !isJoinedRef.current) {
      // Debounce join to avoid flicker on rapid play/pause
      debounceTimerRef.current = setTimeout(() => {
        debounceTimerRef.current = null;
        if (!isJoinedRef.current) {
          socket.emit(SocketEvent.LISTENER_JOIN, {
            slack_id: user.slack_id,
            display_name: user.display_name,
            avatar_url: user.avatar_url,
          });
          isJoinedRef.current = true;
        }
      }, DEBOUNCE_MS);
    } else if (!isPlaying && isJoinedRef.current) {
      // Debounce leave
      debounceTimerRef.current = setTimeout(() => {
        debounceTimerRef.current = null;
        if (isJoinedRef.current) {
          socket.emit(SocketEvent.LISTENER_LEAVE);
          isJoinedRef.current = false;
        }
      }, DEBOUNCE_MS);
    }

    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
    };
  }, [streamState, user, isDemo]);

  // Cleanup on unmount — send leave immediately (no debounce)
  useEffect(() => {
    return () => {
      if (isJoinedRef.current) {
        socket.emit(SocketEvent.LISTENER_LEAVE);
        isJoinedRef.current = false;
      }
    };
  }, []);

  return { listeners };
}
```

**Step 2: Type-check**

Run: `pnpm -r typecheck`
Expected: No errors

**Step 3: Commit**

```bash
git add packages/web/src/hooks/useListeners.ts
git commit -m "feat(web): add useListeners hook for listener join/leave and tracking"
```

---

### Task 5: `JammingDrawer` component

**Files:**
- Create: `packages/web/src/components/JammingDrawer.tsx`

**Step 1: Create the drawer component**

The drawer pattern follows the existing `Sidebar.tsx` pattern but slides from the right. It receives the listener list and open/close state from its parent.

Create `packages/web/src/components/JammingDrawer.tsx`:

```typescript
import type { ListenerInfo } from "@music-player/shared";
import { Headphones, X } from "lucide-react";
import type { ReactNode } from "react";
import { useEffect } from "react";

interface JammingDrawerProps {
  open: boolean;
  onClose: () => void;
  listeners: ListenerInfo[];
}

export function JammingDrawer({ open, onClose, listeners }: JammingDrawerProps): ReactNode {
  // Close on Escape key
  useEffect(() => {
    if (!open) return;

    function handleKeyDown(e: KeyboardEvent): void {
      if (e.key === "Escape") {
        onClose();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <>
      {/* Mobile backdrop */}
      <button
        type="button"
        className="fixed inset-0 z-40 cursor-default bg-overlay md:hidden"
        onClick={onClose}
        aria-label="Close jamming list"
      />

      {/* Drawer panel */}
      <aside
        className="fixed inset-y-0 right-0 z-50 flex w-80 flex-col bg-surface pb-[72px] shadow-lg transform transition-transform duration-200 ease-out"
        role="dialog"
        aria-label="Jamming list"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <div className="flex items-center gap-2.5">
            <Headphones size={20} className="text-green-accent" />
            <span className="text-sm font-semibold text-text-primary">
              Jamming
            </span>
            <span className="rounded-full bg-surface-elevated px-2 py-0.5 text-[11px] font-semibold text-text-muted">
              {listeners.length}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-text-muted transition-colors duration-200 hover:text-text-primary"
            aria-label="Close jamming list"
          >
            <X size={18} />
          </button>
        </div>

        {/* Listener list */}
        <div className="flex-1 overflow-y-auto px-3 py-3">
          {listeners.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 py-12 text-center">
              <Headphones size={32} className="text-text-muted/40" />
              <p className="text-sm text-text-muted">No one is listening yet</p>
            </div>
          ) : (
            <ul className="flex flex-col gap-1">
              {listeners.map((listener) => (
                <li
                  key={listener.slack_id}
                  className="flex items-center gap-3 rounded-lg px-3 py-2 transition-colors hover:bg-surface-hover"
                >
                  {listener.avatar_url ? (
                    <img
                      src={listener.avatar_url}
                      alt={listener.display_name}
                      className="h-8 w-8 shrink-0 rounded-full object-cover"
                      loading="lazy"
                    />
                  ) : (
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface-elevated text-[11px] font-bold text-text-muted">
                      {listener.display_name.charAt(0).toUpperCase()}
                    </div>
                  )}
                  <span className="truncate text-sm font-medium text-text-primary">
                    {listener.display_name}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </aside>
    </>
  );
}
```

**Step 2: Type-check**

Run: `pnpm -r typecheck`
Expected: No errors

**Step 3: Commit**

```bash
git add packages/web/src/components/JammingDrawer.tsx
git commit -m "feat(web): add JammingDrawer component with right-side slide-in"
```

---

### Task 6: `ListenerBadge` component

**Files:**
- Create: `packages/web/src/components/ListenerBadge.tsx`

**Step 1: Create the badge component**

This shows stacked avatars + count in the NowPlayingBar. Hidden when 0 listeners.

Create `packages/web/src/components/ListenerBadge.tsx`:

```typescript
import type { ListenerInfo } from "@music-player/shared";
import { LISTENER_BADGE_MAX_AVATARS } from "@music-player/shared";
import type { ReactNode } from "react";

interface ListenerBadgeProps {
  listeners: ListenerInfo[];
  onClick: () => void;
}

export function ListenerBadge({ listeners, onClick }: ListenerBadgeProps): ReactNode {
  if (listeners.length === 0) return null;

  const visibleListeners = listeners.slice(0, LISTENER_BADGE_MAX_AVATARS);
  const overflowCount = Math.max(0, listeners.length - LISTENER_BADGE_MAX_AVATARS);

  return (
    <button
      type="button"
      onClick={onClick}
      className="flex cursor-pointer items-center gap-2 rounded-full bg-surface-elevated px-2.5 py-1 transition-colors hover:bg-surface-hover"
      aria-label={`${listeners.length} listener${listeners.length === 1 ? "" : "s"} — open jamming list`}
    >
      {/* Stacked avatars */}
      <div className="flex -space-x-2">
        {visibleListeners.map((listener) =>
          listener.avatar_url ? (
            <img
              key={listener.slack_id}
              src={listener.avatar_url}
              alt={listener.display_name}
              className="h-5 w-5 rounded-full object-cover ring-1 ring-surface"
              loading="lazy"
            />
          ) : (
            <div
              key={listener.slack_id}
              className="flex h-5 w-5 items-center justify-center rounded-full bg-surface-hover text-[8px] font-bold text-text-muted ring-1 ring-surface"
            >
              {listener.display_name.charAt(0).toUpperCase()}
            </div>
          ),
        )}
        {overflowCount > 0 && (
          <div className="flex h-5 w-5 items-center justify-center rounded-full bg-surface-hover text-[8px] font-semibold text-text-muted ring-1 ring-surface">
            +{overflowCount}
          </div>
        )}
      </div>

      {/* Count text */}
      <span className="text-[11px] font-semibold text-text-muted">
        {listeners.length}
      </span>
    </button>
  );
}
```

**Step 2: Type-check**

Run: `pnpm -r typecheck`
Expected: No errors

**Step 3: Commit**

```bash
git add packages/web/src/components/ListenerBadge.tsx
git commit -m "feat(web): add ListenerBadge component with stacked avatars"
```

---

### Task 7: Integrate into NowPlayingBar and app layout

**Files:**
- Modify: `packages/web/src/components/NowPlayingBar.tsx:1-310`
- Modify: `packages/web/src/routes/_app.tsx:1-317`

This is the integration task that wires everything together. The key decision: `useListeners` needs `streamState` from `useAudioStream`, which is already called inside `NowPlayingBar`. So the listener state is best lifted to `NowPlayingBarWrapper` in `_app.tsx` or kept inside `NowPlayingBar` itself.

**Approach:** Keep it inside `NowPlayingBar` since it already has access to `streamState` and adding the drawer state there keeps things contained. The drawer renders as a portal-like fixed element, so it doesn't need to be in the layout.

**Step 1: Modify NowPlayingBar**

Add imports at the top of `packages/web/src/components/NowPlayingBar.tsx` (after existing imports, line 16):

```typescript
import { useListeners } from "../hooks/useListeners.js";
import { JammingDrawer } from "./JammingDrawer.js";
import { ListenerBadge } from "./ListenerBadge.js";
```

Add `user` prop to `NowPlayingBarProps` (add after `onToggleAdminControls` on line 26):

```typescript
  user: { slack_id: string; display_name: string; avatar_url: string | null; is_demo: boolean } | null;
```

Inside the `NowPlayingBar` function body, after the existing state declarations (after line 70, after `const isPreparing = ...`), add:

```typescript
  const [drawerOpen, setDrawerOpen] = useState(false);

  const listenerUser = user
    ? { slack_id: user.slack_id, display_name: user.display_name, avatar_url: user.avatar_url }
    : null;

  const { listeners } = useListeners({
    streamState,
    user: listenerUser,
    isDemo: user?.is_demo ?? false,
  });
```

In the right section of the JSX (after the admin controls button, around line 278, just before the volume `<div data-demo-target="now-playing-volume">`), add:

```typescript
        <ListenerBadge
          listeners={listeners}
          onClick={() => setDrawerOpen(true)}
        />
```

At the very end of the return, just before the closing `</div>` of the outermost container (line 307), add the drawer:

```typescript
      <JammingDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        listeners={listeners}
      />
```

**Step 2: Pass `user` prop from NowPlayingBarWrapper**

In `packages/web/src/routes/_app.tsx`, in the `NowPlayingBarWrapper` function (around line 267-281), add the `user` prop to the `<NowPlayingBar>` JSX:

Change:
```typescript
      <NowPlayingBar
        song={nowPlaying ?? null}
        isLoading={isNowPlayingPending}
        onVote={(id) => voteMutation.mutate(id)}
        isAdmin={user?.is_admin ?? false}
        onSeekBroadcast={(seconds) => {
```

To:
```typescript
      <NowPlayingBar
        song={nowPlaying ?? null}
        isLoading={isNowPlayingPending}
        onVote={(id) => voteMutation.mutate(id)}
        isAdmin={user?.is_admin ?? false}
        user={user}
        onSeekBroadcast={(seconds) => {
```

**Step 3: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 4: Manual test**

Run: `pnpm dev`
1. Open the app in two browser tabs with different users
2. Click play on both tabs — both should appear as listeners
3. The ListenerBadge should show stacked avatars and count
4. Click the badge — JammingDrawer should slide in from the right showing both users
5. Pause in one tab — that user should disappear from the list after ~500ms
6. Close tab — user should disappear
7. Press Escape or click X — drawer should close

**Step 5: Commit**

```bash
git add packages/web/src/components/NowPlayingBar.tsx packages/web/src/routes/_app.tsx
git commit -m "feat(web): integrate listener badge and jamming drawer into NowPlayingBar"
```

---

### Task 8: Final type-check, lint, and cleanup

**Files:**
- All modified files

**Step 1: Full type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 2: Fix any lint issues**

Run: `pnpm lint:fix` if needed.

**Step 3: Verify the Socket.IO type consistency**

The `Server` generic in `io.ts` now uses `ClientToServerEvents` as the first param. Verify this doesn't break any existing Socket.IO emit calls by checking that server-to-client events still use `SocketEventMap` (second generic param).

**Step 4: Commit if any fixes were needed**

```bash
git add -A
git commit -m "chore: fix lint and type issues from jamming list integration"
```

---

## File Summary

| Action | File |
|--------|------|
| Modify | `packages/shared/src/types.ts` — add `ListenerInfo`, 3 new `SocketEvent` entries, 3 new `SocketEventMap` handlers |
| Modify | `packages/shared/src/constants.ts` — add `LISTENER_BROADCAST_DEBOUNCE_MS`, `LISTENER_BADGE_MAX_AVATARS` |
| Create | `packages/server/src/lib/listener-tracking.ts` — in-memory Map tracking, dedup, debounced broadcast |
| Modify | `packages/server/src/lib/io.ts` — wire listener join/leave/disconnect into connection handler |
| Create | `packages/web/src/hooks/useListeners.ts` — emit join/leave, receive listener list |
| Create | `packages/web/src/components/JammingDrawer.tsx` — right-side drawer with listener list |
| Create | `packages/web/src/components/ListenerBadge.tsx` — stacked avatars + count badge |
| Modify | `packages/web/src/components/NowPlayingBar.tsx` — integrate badge + drawer + useListeners |
| Modify | `packages/web/src/routes/_app.tsx` — pass `user` prop to NowPlayingBar |
