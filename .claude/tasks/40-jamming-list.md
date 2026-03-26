# Task 40 — Jamming List (Who's Listening)

**Phase:** 6 — Social Features
**Depends on:** —
**Branch:** `feat/40-jamming-list`

---

## Goal

Show who is actively listening to the radio broadcast in a right-side drawer. Users appear when their AudioPlayer is in `playing` state, displaying their Slack name and avatar. Triggered by a listener count badge in the NowPlayingBar. Production only (no demo mode). Optimized for minimal FE/BE overhead: Socket.IO-only tracking, zero polling, zero DB writes.

---

## Data Flow

### New Shared Types

```ts
interface ListenerInfo {
  slack_id: string;
  display_name: string;
  avatar_url: string | null;
}
```

### New Socket.IO Events

Added to `SocketEvent` enum and `SocketEventMap`:

| Event | Direction | Payload | When |
|---|---|---|---|
| `listener:join` | client → server | `ListenerInfo` | AudioPlayer state → `playing` |
| `listener:leave` | client → server | — | AudioPlayer pauses, stops, or unmounts |
| `listeners:updated` | server → client | `ListenerInfo[]` | Listener list changes (debounced 500ms) |

### Server Tracking

- New module: `packages/server/src/lib/listener-tracking.ts`
- In-memory `Map<string, ListenerInfo>` keyed by `socket.id`
- Deduplicates by `slack_id` (multiple tabs → show user once, keep latest socket)
- Auto-remove on Socket.IO `disconnect`
- Debounce broadcast 500ms to batch rapid changes
- Exclude demo sockets (`socket.handshake.query.demo === "true"`)

---

## UI: Jamming Drawer

### NowPlayingBar — Listener Badge

- Location: right section of NowPlayingBar, next to volume controls
- Content: stacked avatars (max 3) + count text (e.g. "5 jamming")
- Hidden when 0 listeners
- Click opens JammingDrawer

### JammingDrawer (right slide-in)

- Width: ~320px, slides from right edge
- Header: "Jamming" title + listener count + close (X) button
- Body: scrollable list — each row = 40px avatar circle + display name
- Mobile: overlay with backdrop (matches existing sidebar pattern)
- Close: X button, click outside (mobile), Escape key
- Z-index: `z-50`
- Bottom padding: 72px (clears NowPlayingBar)
- Conditional mount (not hidden CSS) — renders only when open

### Component Tree

```
NowPlayingBar
  └─ ListenerBadge → click opens drawer

JammingDrawer (portal)
  └─ ListenerList
       └─ ListenerItem × N (avatar + name)
```

---

## Edge Cases

- **Tab close / crash**: Socket.IO `disconnect` → auto-remove
- **Multiple tabs**: Deduplicate by `slack_id`, keep latest socket
- **Server restart**: Map clears. Clients reconnect and re-emit `listener:join` if still playing
- **Rapid play/pause**: Client debounces 500ms before emitting join/leave

---

## Optimization

### FE
- Zero HTTP requests / TanStack Query polling for listener data
- Listener list in `useState` (not query cache)
- Avatar images: `loading="lazy"`, 40px size
- Drawer: conditional mount, not hidden CSS

### BE
- In-memory Map only, zero DB reads/writes
- Debounced broadcast (500ms)
- Broadcast to non-demo sockets only
- Minimal payload: `ListenerInfo[]`

---

## Acceptance Criteria

- [ ] New `ListenerInfo` type in shared package
- [ ] New Socket.IO events: `listener:join`, `listener:leave`, `listeners:updated`
- [ ] Server `listener-tracking.ts` module with in-memory Map, dedup by slack_id, auto-cleanup on disconnect
- [ ] Client emits `listener:join` when AudioPlayer enters `playing`, `listener:leave` on pause/stop/unmount
- [ ] Client debounces join/leave emissions (500ms)
- [ ] Server debounces `listeners:updated` broadcasts (500ms)
- [ ] ListenerBadge in NowPlayingBar shows stacked avatars + count, hidden when 0
- [ ] JammingDrawer slides from right, shows scrollable list of avatar + name
- [ ] Drawer closes on X, Escape, click outside (mobile)
- [ ] Multiple tabs same user → appears once in list
- [ ] Demo mode excluded — no listener tracking for demo sockets
- [ ] Zero polling, zero DB writes for this feature
- [ ] Passes typecheck and lint
