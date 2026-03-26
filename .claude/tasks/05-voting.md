# Task 05 — Voting System

**Phase:** 1 — Core MVP
**Depends on:** 01 (db-schema), 02 (slack-oauth), 04 (add-song)
**Blocks:** 06 (playlist-queue), 10 (dashboard-ui)

---

## Goal

Allow any authenticated user to vote on songs in today's playlist. 1 vote per user per song, toggleable (vote again = unvote). No self-voting. Unlimited songs can be voted on. Vote count determines play order.

---

## UI: Screen 4 — Voting (`/voting`)

From the design:
- Grid layout of song cards (3 columns)
- Each card shows: thumbnail, title, artist, added-by, vote count
- Filter tabs: Hot | Rising | New | All
- Vote button on each card (up arrow + count)
- Active vote state: button highlighted green
- Counter top-right: `7 votes cast today`

---

## Vote Filters

| Tab | Logic |
|---|---|
| **Hot** | Sorted by total vote count descending |
| **Rising** | Songs with most new votes in last 30 minutes |
| **New** | Sorted by `created_at` descending (newest first) |
| **All** | All songs today, sorted by vote count |

---

## Server Routes

### Internal API (packages/server/src/routes/internal.ts)

#### `POST /internal/votes/toggle`
- Input: `{ song_id: number }`
- Auth-gated
- Prevents self-voting: if `song.added_by === current_user.slack_id` → return 403
- If vote exists: delete it (unvote), return `{ voted: false, vote_count: n }`
- If no vote: insert it, return `{ voted: true, vote_count: n }`
- `vote_count` = current count after operation

#### `POST /internal/votes/songs-today`
- Input: `{ filter: 'hot' | 'rising' | 'new' | 'all' }`
- Returns songs for today with:
  - `vote_count` (LEFT JOIN count)
  - `user_voted` (boolean — did current user vote for this song?)
  - `is_own_song` (boolean — did current user add this song?)
- Filter logic applied server-side
- Only returns songs with `status = 'active'`

#### `POST /internal/votes/my-votes-today`
- Returns count of votes cast by current user today

---

## Rising Algorithm

```sql
-- Songs with most votes in last 30 minutes
SELECT song_id, COUNT(*) as recent_votes
FROM votes
WHERE created_at > datetime('now', '-30 minutes')
GROUP BY song_id
ORDER BY recent_votes DESC
```

---

## Web Implementation

### Route: `/voting` (`routes/voting.tsx`)
- Loader: fetch songs for today with `filter = 'hot'` (default)
- Tab switching: refetch with new filter (use TanStack Query for client-side)
- Vote button: optimistic update (flip `user_voted`, adjust count), then call server fn
- Vote toggle server function: `toggleVote(song_id)` → `/internal/votes/toggle`

### Vote Button Component
- Shows chevron-up icon + count
- Green/highlighted when `user_voted = true`
- Disabled (greyed out) when `is_own_song = true` with tooltip "Can't vote for your own song"
- Optimistic state update on click

---

## Acceptance Criteria

- [ ] Clicking vote button toggles vote (on → off → on)
- [ ] Vote count updates immediately (optimistic update)
- [ ] Cannot vote for own song (button disabled, tooltip shown)
- [ ] Filter tabs switch between Hot / Rising / New / All correctly
- [ ] Rising tab shows songs with recent vote activity
- [ ] Blacklisted/suspended songs not shown
- [ ] `pnpm -r typecheck` passes
