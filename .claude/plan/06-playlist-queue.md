# Plan: 06 — Playlist Queue + Daily Reset

**Task spec:** `.claude/tasks/06-playlist-queue.md`
**Design file:** `designs/full-design.pen` → node `seXbB` (Screen 2 - Playlist Queue)

---

## Design Reference

### Design Tokens (from `get_variables`)

| Token | Value | Usage |
|---|---|---|
| `page-bg` | `#121212` | Page background |
| `surface` | `#1E1E1E` | Card/row backgrounds, reset timer pill bg |
| `surface-elevated` | `#282828` | Vote badge bg |
| `surface-hover` | `#333333` | Hover states |
| `border` | `#333333` | Divider lines |
| `green-accent` | `#1DB954` | Rank numbers (top 3), vote icon, sort button bg |
| `text-primary` | `#FFFFFF` | Song titles, vote counts |
| `text-secondary` | `#B3B3B3` | Artist names, added-by, column headers |
| `text-muted` | `#6A6A6A` | Table header labels, duration, rank 4+ numbers |

### Typography

| Element | Font | Size | Weight |
|---|---|---|---|
| Page title ("Today's Playlist") | Plus Jakarta Sans | 28px | 700 |
| Page subtitle | Inter | 13px | normal |
| Table headers (#, TITLE, ADDED BY, etc.) | Inter | 11px | 600, letter-spacing: 1px |
| Rank numbers | JetBrains Mono | 14px | 600 |
| Song title | Inter | 14px | 600 |
| Artist name | Inter | 12px | normal |
| Added-by name | Inter | 13px | normal |
| Duration | JetBrains Mono | 13px | normal |
| Vote count | JetBrains Mono | 13px | 600 |
| Reset timer text | JetBrains Mono | 12px | 500 |
| Sort button text | Inter | 12px | 600 |

### Layout Description

- **Header**: flex row, space-between. Left: title + subtitle (gap-4 vertical). Right: reset timer pill + sort button (gap-12).
- **Table header row**: flex, gap-12, padding 10px 16px. Columns: # (32px), thumbnail placeholder (48px), TITLE (fill), ADDED BY (120px fixed), DURATION (80px fixed), VOTES (80px fixed, right-aligned).
- **Divider**: 1px line, `$border` color, full width.
- **Song rows**: flex, gap-12, padding 10px 16px, rounded-8, bg `$surface`. Each row: rank# (32w), thumbnail (48x48 rounded-6), title+artist (fill, vertical gap-2), added-by (120w), duration (80w), vote badge (80w).
- **Vote badge**: pill shape (rounded-24), bg `$surface-elevated`, padding 6px 12px, gap-6. Contains chevron-up icon (16px, green) + count.
- **Rank styling**: top 3 ranks use `$green-accent` color; rank 4+ uses `$text-secondary`.
- **Reset timer pill**: bg `$surface`, rounded-8, padding 8px 14px, gap-8. Timer icon (14px, `$text-muted`) + text (`$text-secondary`).
- **Sort button**: bg `$green-accent`, rounded-8, padding 8px 14px, gap-8. Arrow icon + text both `#121212`.

---

## Tasks

### Task 1: Add shared types and constants

**Files:** `packages/shared/src/types.ts`, `packages/shared/src/constants.ts`

Add to `types.ts`:
```typescript
export interface PlaylistSong {
  id: number;
  rank: number;
  youtube_id: string;
  title: string;
  thumbnail_url: string | null;
  added_by_name: string;
  vote_count: number;
  created_at: string;
}

export interface PlaylistResponse {
  songs: PlaylistSong[];
  is_fallback: boolean;
  fallback_date: string | null;
}

export interface NowPlaying {
  id: number;
  youtube_id: string;
  title: string;
  thumbnail_url: string | null;
  added_by_name: string;
  vote_count: number;
}
```

Add to `constants.ts`:
```typescript
export const PLAYLIST_POLL_INTERVAL_MS = 30_000;
export const FALLBACK_PLAYLIST_LIMIT = 10;
export const HCM_TIMEZONE = "Asia/Ho_Chi_Minh";
```

**Acceptance:** `pnpm -r typecheck` passes.

---

### Task 2: Add server routes — `POST /internal/playlist/today` and `POST /internal/playlist/now-playing`

**File:** `packages/server/src/routes/internal.ts`

#### Route: `POST /playlist/today`

No auth required (public playlist view). Accepts empty body or `{}`.

SQL query:
```sql
SELECT
  s.id, s.youtube_id, s.title, s.thumbnail_url,
  u.display_name AS added_by_name,
  COUNT(v.user_id) AS vote_count,
  s.created_at
FROM songs s
LEFT JOIN votes v ON v.song_id = s.id
JOIN users u ON u.slack_id = s.added_by
WHERE s.date = ?1 AND s.status = 'active'
GROUP BY s.id
ORDER BY vote_count DESC, s.created_at ASC
```

Map results adding `rank` (1-indexed based on position in sorted array).

**Fallback logic:** If the query returns 0 rows:
1. Query `history` table for yesterday's date: `SELECT snapshot FROM history WHERE date = ?1`
2. Parse the JSON snapshot, take top 10 entries
3. Return `{ songs: [...], is_fallback: true, fallback_date: 'YYYY-MM-DD' }`
4. If no history either, return `{ songs: [], is_fallback: false, fallback_date: null }`

Normal response: `{ songs: [...], is_fallback: false, fallback_date: null }`

Yesterday's date computation: use `todayHCM()` to get today, then compute yesterday via `date-fns` `subDays` + format, or just do a new Date manipulation in HCM timezone. Import a helper or compute inline.

#### Route: `POST /playlist/now-playing`

No auth required. Returns the top-ranked song (same query as above but `LIMIT 1`).

If no songs today and no fallback, return `null` data.

Response: `{ success: true, data: NowPlaying | null }`

**Acceptance:** Both routes return correct JSON. `pnpm -r typecheck` passes.

---

### Task 3: Add daily reset scheduler

**File:** `packages/server/src/lib/reset-scheduler.ts` (new file)

```typescript
import { HCM_TIMEZONE, FALLBACK_PLAYLIST_LIMIT } from "@music-player/shared";
import db from "./db.js";
import { todayHCM } from "./time.js";

export function scheduleDailyReset(): void {
  const msUntilMidnight = getMsUntilMidnightHCM();
  setTimeout(() => {
    runDailyReset();
    // Reschedule for next midnight
    scheduleDailyReset();
  }, msUntilMidnight);
  const hours = Math.floor(msUntilMidnight / 3_600_000);
  const mins = Math.floor((msUntilMidnight % 3_600_000) / 60_000);
  console.log(`[Reset] Next daily reset in ${hours}h ${mins}m`);
}

function getMsUntilMidnightHCM(): number {
  // Calculate ms until next midnight in Asia/Ho_Chi_Minh
  const now = new Date();
  // Get current HCM time parts
  const hcmParts = new Intl.DateTimeFormat("en-CA", {
    timeZone: HCM_TIMEZONE,
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
    hour12: false,
  }).formatToParts(now);
  // ... compute remaining ms until 00:00:00 HCM
}

function runDailyReset(): void {
  const today = todayHCM(); // This is "today" which is about to end (called near midnight)

  // Snapshot today's ranked playlist
  const rows = db.prepare(`
    SELECT s.id, s.youtube_id, s.title, s.thumbnail_url,
           u.display_name AS added_by_name,
           COUNT(v.user_id) AS vote_count,
           s.created_at
    FROM songs s
    LEFT JOIN votes v ON v.song_id = s.id
    JOIN users u ON u.slack_id = s.added_by
    WHERE s.date = ?1 AND s.status = 'active'
    GROUP BY s.id
    ORDER BY vote_count DESC, s.created_at ASC
  `).all(today);

  // Archive to history
  db.prepare(
    "INSERT OR REPLACE INTO history (date, snapshot) VALUES (?1, ?2)"
  ).run(today, JSON.stringify(rows));

  console.log(`[Reset] Archived ${rows.length} songs for ${today}`);
}

// Also export runDailyReset for manual testing
export { runDailyReset as triggerManualReset };
```

**Wire up:** Import and call `scheduleDailyReset()` in `packages/server/src/index.ts` after app setup.

**Acceptance:** Reset scheduler starts on server boot. `runDailyReset` correctly archives. `pnpm -r typecheck` passes.

---

### Task 4: Add web server function for playlist

**File:** `packages/web/src/lib/playlist.ts` (new file)

```typescript
import type { NowPlaying, PlaylistResponse } from "@music-player/shared";
import { createServerFn } from "@tanstack/react-start";
import { forwardToServer } from "./internal-api.js";

export const fetchTodayPlaylist = createServerFn({ method: "POST" })
  .handler(async (): Promise<PlaylistResponse> => {
    return forwardToServer<PlaylistResponse>("/playlist/today", {});
  });

export const fetchNowPlaying = createServerFn({ method: "POST" })
  .handler(async (): Promise<NowPlaying | null> => {
    return forwardToServer<NowPlaying | null>("/playlist/now-playing", {});
  });
```

**Note:** These don't require auth (public playlist view), so no `session_id` needed.

**Acceptance:** Functions compile. `pnpm -r typecheck` passes.

---

### Task 5: Implement playlist UI page

**File:** `packages/web/src/routes/_app/playlist.tsx` (replace stub)

#### Components

1. **PlaylistHeader** — title, subtitle, reset timer pill, sort button
2. **PlaylistTableHead** — column headers row
3. **PlaylistRow** — individual song row
4. **VoteBadge** — vote count pill (display only, no click action)
5. **FallbackBanner** — shown when `is_fallback === true`

#### Data fetching

- Route loader: `fetchTodayPlaylist()` — provides initial data
- `useSuspenseQuery` with key `["playlist", "today"]`, `refetchInterval: PLAYLIST_POLL_INTERVAL_MS` for auto-refresh
- `staleTime: 10_000` (allow slight stale to avoid flash)

#### Reset countdown timer

The design shows "Resets in 06:42:18". Compute time remaining until midnight HCM:
- Use a `useEffect` + `setInterval(1000)` to update a countdown state every second
- Display in `HH:MM:SS` format
- Use `Intl.DateTimeFormat` with `Asia/Ho_Chi_Minh` timezone to compute current HCM time

#### Layout (matching design)

Header section:
```
flex items-center justify-between w-full
  Left: flex flex-col gap-1
    h1: font-jakarta text-[28px] font-bold text-text-primary  → "Today's Playlist"
    p:  text-[13px] text-text-secondary                        → subtitle
  Right: flex items-center gap-3
    Reset pill: flex items-center gap-2 rounded-lg bg-surface px-3.5 py-2
      Timer icon (14px, text-muted) + text (font-mono text-xs font-medium text-text-secondary)
    Sort button: flex items-center gap-2 rounded-lg bg-green-accent px-3.5 py-2
      ArrowUpDown icon (14px, text-page-bg) + text (text-xs font-semibold text-page-bg)
```

Table header:
```
flex items-center gap-3 px-4 py-2.5 w-full
  # (w-8, text-[11px] font-semibold tracking-wider text-text-muted uppercase)
  thumb spacer (w-12)
  TITLE (flex-1, same text style)
  ADDED BY (w-[120px], same)
  DURATION (w-20, same)
  VOTES (w-20, text-right, same)
```

Divider: `h-px bg-border w-full`

Song rows (scrollable container, gap-0.5):
```
flex items-center gap-3 px-4 py-2.5 rounded-lg bg-surface w-full
  Rank (w-8, font-mono text-sm font-semibold, green-accent for 1-3, text-secondary for 4+)
  Thumbnail (w-12 h-12 rounded-md object-cover)
  Info (flex-1 flex flex-col gap-0.5)
    Title (text-sm font-semibold text-text-primary truncate)
    Artist (text-xs text-text-secondary) — NOTE: we don't have artist in data, show "-" or parse from title
  Added by (w-[120px] text-[13px] text-text-secondary)
  Duration (w-20 font-mono text-[13px] text-text-muted) → show "-:--" (no duration data)
  Vote badge (w-20)
    pill: flex items-center gap-1.5 rounded-full bg-surface-elevated px-3 py-1.5
      ChevronUp 16px green-accent + count font-mono text-[13px] font-semibold text-text-primary
```

Fallback banner (when `is_fallback === true`):
```
flex items-center gap-2 rounded-lg bg-surface px-4 py-3
  Info icon (text-yellow-accent)
  "Queue is empty — playing yesterday's favorites" (text-sm text-text-secondary)
```

Empty state (no songs at all):
```
flex flex-1 items-center justify-center
  "No songs in today's playlist yet. Add songs to get started!" (text-text-muted)
```

#### Rank color logic

```typescript
const rankVariants: Record<"top" | "normal", string> = {
  top: "text-green-accent",
  normal: "text-text-secondary",
};
// rank <= 3 → "top", else → "normal"
```

**Acceptance:**
- Playlist displays sorted by vote count
- Top 3 ranks highlighted green
- Table columns match design widths
- Reset timer counts down
- Fallback banner shows when applicable
- Auto-refreshes every 30s
- `pnpm -r typecheck` passes

---

## Execution Order

```
Task 1 (shared types/constants)
  ↓
Task 2 (server routes) + Task 3 (reset scheduler)  ← can be parallel
  ↓
Task 4 (web server function)
  ↓
Task 5 (playlist UI)
```

---

## Verification

After all tasks:
1. `pnpm -r typecheck` — must pass
2. `pnpm -r lint` — must pass (run `pnpm lint:fix` if needed)
3. Visual comparison: screenshot design node `seXbB` vs running app at `/playlist`
4. Manual test: empty queue shows fallback banner
5. Manual test: reset scheduler logs next reset time on server boot
