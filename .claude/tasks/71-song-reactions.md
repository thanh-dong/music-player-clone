# Task 71 — Song Reactions (Emoji Responses)

**Phase:** 6 — Social Features
**Depends on:** —
**Blocks:** —
**Branch:** `feat/71-song-reactions`

---

## Goal

Add real-time emoji reactions to songs — both the now-playing track and queue songs. Users can react with any emoji (full picker), add multiple unique emojis per song (Slack-style, one of each), and toggle reactions on/off. Reactions are persisted in the database, broadcast via Socket.IO, and displayed as grouped emoji badges with counts. The now-playing area shows floating animated emojis when new reactions arrive. No points or gamification — reactions are purely social/expressive.

---

## Data Model

**Migration V18 — `song_reactions` table:**

```sql
CREATE TABLE song_reactions (
  song_id    INTEGER NOT NULL REFERENCES songs(id),
  user_id    TEXT    NOT NULL REFERENCES users(slack_id),
  emoji      TEXT    NOT NULL,
  created_at TEXT    NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (song_id, user_id, emoji)
);
```

Composite PK enforces one-of-each-emoji per user per song. No cap on distinct emojis per user.

**Shared Types:**

```typescript
interface ReactionGroup {
  emoji: string;
  count: number;
  user_ids: string[];
}

interface ReactionsUpdatedPayload {
  song_id: number;
  reactions: ReactionGroup[];
  changed: {
    emoji: string;
    user_id: string;
    user_name: string;
    action: "added" | "removed";
  };
}
```

**Shared Constants:**

- `REACTION_EMOJI_MAX_LENGTH = 32` (handles compound emojis like flags)

**Socket Event:**

- `reactions:updated` — added to `SocketEvent` enum and `SocketEventMap`

---

## Server Routes

### `POST /internal/reactions/toggle`

- **Input:** `{ song_id: number, emoji: string, session_id: string }`
- **Validation:** Zod schema, emoji length <= 32 chars, song must exist
- **Logic:** If row exists → DELETE (un-react). If not → INSERT. Toggle pattern matching votes.
- **Response:** `{ success: true, data: { reacted: boolean, reactions: ReactionGroup[] } }`
- **Side effect:** Broadcast `reactions:updated` via Socket.IO with `changed` field

### `GET /internal/reactions/:songId`

- **Response:** `{ success: true, data: { reactions: ReactionGroup[] } }`

### Extended existing routes

- `/internal/songs/queue` and `/internal/nowplaying` responses extended to include `reactions: ReactionGroup[]` per song

---

## UI: Reaction Bar (queue rows + now-playing)

- Horizontal row of emoji badges: each shows emoji + count (e.g. `🔥 3`)
- Current user's reactions get a highlighted/active border
- Click existing badge → toggle that reaction on/off
- `+` button at end → opens emoji picker popover
- Compact variant for queue rows, larger for now-playing

## UI: Emoji Picker

- `@emoji-mart/react` + `@emoji-mart/data` — popover anchored to `+` button
- Closes on emoji selection, immediately toggles reaction

## UI: Floating Animation (now-playing only)

- On `reactions:updated` socket event with `action: "added"` matching current song → spawn floating emoji
- Emoji drifts upward and fades out over ~1.5s via Framer Motion
- Multiple simultaneous reactions offset to avoid overlap
- Appears on desktop bar and fullscreen modal, not on queue rows or mobile mini-bar

---

## Component Breakdown

| Component | Purpose |
|-----------|---------|
| `ReactionBar` | Grouped emoji badges, toggle clicks, `+` button |
| `ReactionPicker` | Popover wrapping emoji-mart |
| `FloatingReaction` | Single animated emoji (Framer Motion) |
| `FloatingReactionLayer` | Socket listener on now-playing, spawns FloatingReaction instances |

---

## Data Flow

1. User clicks badge or picks emoji
2. `toggleReaction` server function → `forwardToServer()` → `POST /internal/reactions/toggle`
3. Server toggles DB row, queries updated groups, responds
4. Server broadcasts `reactions:updated` (with `changed` field for animation)
5. All clients update TanStack Query cache + trigger floating animation if now-playing matches
6. Optimistic update on toggle (revert on error)

**Demo mode:** Reactions broadcast to `"demo"` room per existing pattern.

---

## Files Touched

| Package | File | Change |
|---------|------|--------|
| `shared` | `src/types.ts` | Add `ReactionGroup`, `ReactionsUpdatedPayload` |
| `shared` | `src/constants.ts` | Add `REACTION_EMOJI_MAX_LENGTH` |
| `shared` | `src/socket-events.ts` | Add `REACTIONS_UPDATED` event |
| `server` | `src/lib/schema.ts` | V18 migration |
| `server` | `src/routes/internal/reactions.ts` | New — toggle + get routes |
| `server` | `src/routes/internal/index.ts` | Mount reactions sub-app |
| `server` | `src/routes/internal/songs.ts` | Extend queue/nowplaying with reactions |
| `web` | `src/lib/reactions.ts` | Server functions |
| `web` | `src/components/ReactionBar.tsx` | Emoji badges + toggle |
| `web` | `src/components/ReactionPicker.tsx` | Popover with emoji-mart |
| `web` | `src/components/FloatingReaction.tsx` | Animated emoji |
| `web` | `src/components/FloatingReactionLayer.tsx` | Socket listener + spawner |
| `web` | `src/components/NowPlayingBar.tsx` | Integrate ReactionBar + FloatingReactionLayer |
| `web` | `src/components/PlaylistQueueRow.tsx` | Integrate compact ReactionBar |

---

## Out of Scope

- No points/gamification for reactions
- No reaction-based achievements
- No Slack bot integration for reactions
- No reaction analytics/leaderboards
- No reaction notifications

---

## Acceptance Criteria

- [ ] `song_reactions` table created via V18 migration
- [ ] Users can add/remove emoji reactions on any active song (queue + now-playing)
- [ ] Full emoji picker available via `@emoji-mart/react`
- [ ] Multiple unique emojis per user per song (Slack-style)
- [ ] Reactions displayed as grouped badges with counts
- [ ] Current user's reactions visually highlighted
- [ ] Clicking existing badge toggles reaction on/off
- [ ] Real-time updates via Socket.IO — all clients see reactions instantly
- [ ] Floating emoji animation on now-playing area when new reactions arrive
- [ ] Optimistic UI updates on toggle
- [ ] Demo mode isolates reactions to demo room
- [ ] Emoji input validated (max 32 chars, rejects non-emoji text)
- [ ] Server returns reactions alongside queue and now-playing data
