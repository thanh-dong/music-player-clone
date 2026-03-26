# Task 01 — Database Schema & Migrations

**Phase:** 1 — Core MVP
**Depends on:** —
**Blocks:** All other tasks

---

## Goal

Define and implement the full SQLite database schema in `packages/server/src/lib/db-schema.ts`. All tables needed for Phase 1 (and stubs for later phases) should be created here.

---

## Tables to Create

### `users`
```sql
CREATE TABLE IF NOT EXISTS users (
  slack_id       TEXT PRIMARY KEY,
  display_name   TEXT NOT NULL,
  avatar_url     TEXT,
  email          TEXT,
  is_admin       INTEGER NOT NULL DEFAULT 0,  -- 0=false, 1=true
  points         INTEGER NOT NULL DEFAULT 0,
  streak_days    INTEGER NOT NULL DEFAULT 0,
  last_active_date TEXT,                       -- YYYY-MM-DD in HCM timezone
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);
```

### `sessions`
```sql
CREATE TABLE IF NOT EXISTS sessions (
  id         TEXT PRIMARY KEY,   -- random UUID
  user_id    TEXT NOT NULL REFERENCES users(slack_id),
  expires_at TEXT NOT NULL,      -- ISO datetime
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
```

### `songs`
```sql
CREATE TABLE IF NOT EXISTS songs (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  youtube_url   TEXT NOT NULL,
  youtube_id    TEXT NOT NULL,              -- extracted video ID
  title         TEXT NOT NULL,
  thumbnail_url TEXT,
  added_by      TEXT NOT NULL REFERENCES users(slack_id),
  date          TEXT NOT NULL,              -- YYYY-MM-DD in HCM timezone
  status        TEXT NOT NULL DEFAULT 'active',  -- active | suspended | blacklisted
  genre         TEXT,                       -- manual or from YouTube API (Phase 4)
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(youtube_id, date)                  -- no duplicates per day
);
```

### `votes`
```sql
CREATE TABLE IF NOT EXISTS votes (
  song_id    INTEGER NOT NULL REFERENCES songs(id),
  user_id    TEXT NOT NULL REFERENCES users(slack_id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (song_id, user_id)            -- 1 vote per user per song
);
```

### `flags`
```sql
CREATE TABLE IF NOT EXISTS flags (
  song_id    INTEGER NOT NULL REFERENCES songs(id),
  user_id    TEXT NOT NULL REFERENCES users(slack_id),
  reason     TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (song_id, user_id)            -- 1 flag per user per song
);
```

### `blacklisted_songs`
```sql
CREATE TABLE IF NOT EXISTS blacklisted_songs (
  youtube_id  TEXT PRIMARY KEY,
  title       TEXT NOT NULL,
  blocked_by  TEXT NOT NULL REFERENCES users(slack_id),
  blocked_at  TEXT NOT NULL DEFAULT (datetime('now')),
  reason      TEXT
);
```

### `blocked_genres`
```sql
CREATE TABLE IF NOT EXISTS blocked_genres (
  genre       TEXT PRIMARY KEY,
  blocked_by  TEXT NOT NULL REFERENCES users(slack_id),
  blocked_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
```

### `history`
```sql
CREATE TABLE IF NOT EXISTS history (
  date       TEXT PRIMARY KEY,              -- YYYY-MM-DD in HCM timezone
  snapshot   TEXT NOT NULL,                 -- JSON array of ranked songs
  archived_at TEXT NOT NULL DEFAULT (datetime('now'))
);
```

### `skips` (Phase 2 stub — create now, UI in Phase 4)
```sql
CREATE TABLE IF NOT EXISTS skips (
  song_id    INTEGER NOT NULL REFERENCES songs(id),
  user_id    TEXT NOT NULL REFERENCES users(slack_id),
  iso_week   TEXT NOT NULL,                 -- e.g. "2026-W08"
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, iso_week)           -- 1 skip per user per week
);
```

### `achievements` (Phase 2 stub — create now)
```sql
CREATE TABLE IF NOT EXISTS achievements (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    TEXT NOT NULL REFERENCES users(slack_id),
  type       TEXT NOT NULL,                 -- dj_of_week | crowd_pleaser | early_bird | etc.
  earned_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
```

---

## Implementation Notes

- File: `packages/server/src/lib/db-schema.ts`
- The existing `db-schema.ts` has a migration runner pattern — extend it, don't replace it
- Run all `CREATE TABLE IF NOT EXISTS` statements in sequence
- Add WAL mode and foreign key pragma at DB init in `db.ts` (check if already set)
- All datetime values stored as ISO strings in UTC; convert to HCM (UTC+7) in application logic, not DB

---

## Acceptance Criteria

- [ ] All tables created on server startup without errors
- [ ] `pnpm -r typecheck` passes
- [ ] Foreign key constraints enforced (PRAGMA foreign_keys = ON)
- [ ] Unique constraints enforced (test: insert duplicate vote → error)
