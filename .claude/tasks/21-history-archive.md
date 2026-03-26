# Task 18 — Song History & Archive Browser

**Phase:** 4 — Polish
**Depends on:** Phase 1 complete (06-playlist-queue for archive logic)
**Blocks:** —

---

## Goal

Allow users to browse past daily playlists. Each archived day shows the ranked songs, vote counts, and who added them.

---

## UI

New page: `/history`

- Date picker or list of past dates (most recent first)
- Selecting a date shows that day's ranked playlist snapshot
- Each song row: rank, thumbnail, title, added-by, vote count (from snapshot)
- Read-only — no voting or flagging on archived songs

---

## Data Source

`history` table (from task 01):
```sql
history (date TEXT PRIMARY KEY, snapshot TEXT -- JSON, archived_at TEXT)
```

The `snapshot` is a JSON array of ranked songs stored at midnight reset.

---

## Internal API

#### `POST /internal/history/dates`
- Returns list of dates with archived playlists: `[{ date, song_count, top_song_title }]`
- Sorted most recent first
- Limit 30 days by default

#### `POST /internal/history/date`
- Input: `{ date: string }` (YYYY-MM-DD)
- Returns the snapshot for that date (parsed JSON array)

---

## Web Route

### `/history` (`routes/history.tsx`)
- Loader: fetch available dates
- Date selection: click a date → fetch and display that day's snapshot
- Default: show most recent archived date

---

## Acceptance Criteria

- [ ] History page lists all archived dates
- [ ] Clicking a date shows that day's ranked playlist
- [ ] Vote counts shown are historical (from snapshot, not recalculated)
- [ ] No voting/flagging controls on archive view
- [ ] `pnpm -r typecheck` passes
