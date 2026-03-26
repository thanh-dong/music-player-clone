# Task 06 — Playlist Queue + Daily Reset

**Phase:** 1 — Core MVP
**Depends on:** 01 (db-schema), 04 (add-song), 05 (voting)
**Blocks:** 10 (dashboard-ui)

---

## Goal

Display today's playlist sorted by vote count. Implement midnight reset (Asia/Ho_Chi_Minh) that archives the current queue to history and clears active songs. Empty queue falls back to yesterday's top 10.

---

## UI: Screen 2 — Playlist Queue (`/playlist`)

From the design:
- Table layout: rank #, thumbnail, title/artist, added-by, duration, votes
- Subtitle: "Songs are played in order of votes. Playlist resets daily at midnight"
- Rows sorted by vote count descending; tie-break = earliest `created_at`
- Duration shown in `m:ss` format (from oEmbed — note: oEmbed doesn't return duration; store as null or fetch separately)

---

## Play Order Rules

1. Primary sort: `vote_count DESC`
2. Tie-break: `created_at ASC` (earlier submission plays first)
3. Only `status = 'active'` songs shown

---

## Server Routes

### Internal API

#### `POST /internal/playlist/today`
- Returns today's playlist in play order
- Each item: `id`, `rank`, `youtube_id`, `title`, `thumbnail_url`, `added_by_name`, `vote_count`, `created_at`
- `rank` = computed 1-N based on sort order

#### `POST /internal/playlist/now-playing`
- Returns the song currently at rank #1 (highest votes, active)
- Used by Dashboard and extension (future)

---

## Daily Reset

### Midnight Job (packages/server/src/lib/reset-scheduler.ts)

```typescript
// Run at midnight Asia/Ho_Chi_Minh every day
// Use setInterval or a cron-like approach with Bun

export function scheduleDaily Reset() {
  // Calculate ms until next midnight HCM
  // setTimeout → run reset → schedule next
}

async function runDailyReset() {
  const yesterday = todayHCM()  // called just before midnight crosses

  // 1. Get current active songs, sorted by vote count
  const snapshot = await getRankedPlaylist(yesterday)

  // 2. Archive to history
  await db.run(
    'INSERT OR REPLACE INTO history (date, snapshot) VALUES (?, ?)',
    [yesterday, JSON.stringify(snapshot)]
  )

  // 3. Songs stay in DB (for history queries) but date already isolates them
  //    No deletion needed — tomorrow's songs will have a new date

  // 4. Log reset complete
  console.log(`[Reset] Daily playlist archived for ${yesterday}`)
}
```

**Note:** Songs are never deleted — they're scoped by `date` column. "Reset" just means tomorrow starts fresh. The archive is the `history` table snapshot.

---

## Empty Queue Fallback

When `today's active songs count = 0`:
- Fetch yesterday's `history` snapshot
- Return top 10 songs from snapshot (already ranked)
- Flag response with `{ is_fallback: true, fallback_date: 'YYYY-MM-DD' }`
- UI shows banner: "Queue is empty — playing yesterday's favorites"

---

## Web Implementation

### Route: `/playlist` (`routes/playlist.tsx`)
- Loader: fetch today's playlist via server function
- Poll every 30s for vote count updates (or use TanStack Query `refetchInterval`)
- Show fallback banner if `is_fallback = true`
- Rank numbers update live as votes change

### Duration Note
- YouTube oEmbed does NOT return duration
- Display `-:--` for now; Phase 4 (YouTube Data API) will fill this in

---

## Acceptance Criteria

- [ ] Playlist shows songs sorted by vote count (highest first)
- [ ] Ties broken by submission time (earlier = higher rank)
- [ ] Suspended/blacklisted songs not shown
- [ ] Midnight reset runs at correct HCM time (test with manual trigger)
- [ ] History snapshot saved on reset
- [ ] Empty queue shows fallback (yesterday's top 10) with banner
- [ ] Queue updates within 30s of vote changes
- [ ] `pnpm -r typecheck` passes
