# Database Schema & Migrations — Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Define and implement the full SQLite database schema with 10 tables (8 Phase 1 + 2 stubs) in the existing migration runner, plus enable foreign key enforcement.

**Architecture:** Extend the existing `runMigrations()` in `db-schema.ts` with a version-2 migration that creates all tables via `CREATE TABLE IF NOT EXISTS`. Enable `PRAGMA foreign_keys = ON` in `db.ts` alongside the existing WAL pragma.

**Tech Stack:** bun:sqlite, TypeScript

**Task spec:** `.claude/tasks/01-db-schema.md`

**Depends on:** Nothing (this is the first task)

---

## Current State

- `packages/server/src/lib/db.ts` — Creates the DB, sets WAL mode, calls `runMigrations(db)`. Does NOT enable foreign keys.
- `packages/server/src/lib/db-schema.ts` — Has a version-tracked migration runner. Currently only creates the `_migrations` table (version 1).
- No business tables exist yet.

---

## Step 1 — Enable foreign key enforcement in `db.ts`

**File:** Modify `packages/server/src/lib/db.ts`

**What:** Add `PRAGMA foreign_keys = ON` so SQLite enforces all `REFERENCES` constraints. Without this, foreign keys are ignored by SQLite.

**Change:** Add one line after the existing WAL pragma (line 10):

```typescript
db.exec("PRAGMA foreign_keys = ON");
```

The relevant section of `db.ts` should become:

```typescript
const db = new Database(DATABASE_PATH);
db.exec("PRAGMA journal_mode = WAL");
db.exec("PRAGMA foreign_keys = ON");

runMigrations(db);
```

**Why before migrations:** Foreign key pragma must be set per-connection before any statements that depend on it. Setting it before `runMigrations` ensures FK checks apply during table creation too.

**Verify:** `pnpm -r typecheck` passes.

---

## Step 2 — Add all tables as migration version 2

**File:** Modify `packages/server/src/lib/db-schema.ts`

**What:** Add a `SCHEMA_V2` constant with all 10 `CREATE TABLE IF NOT EXISTS` statements, then apply it inside `runMigrations()` guarded by a version-2 check.

**Full replacement of the file:**

```typescript
import type { Database } from "bun:sqlite";

const SCHEMA_V1 = `
  CREATE TABLE IF NOT EXISTS _migrations (
    version INTEGER PRIMARY KEY,
    applied_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );
`;

const SCHEMA_V2 = `
  CREATE TABLE IF NOT EXISTS users (
    slack_id       TEXT PRIMARY KEY,
    display_name   TEXT NOT NULL,
    avatar_url     TEXT,
    email          TEXT,
    is_admin       INTEGER NOT NULL DEFAULT 0,
    points         INTEGER NOT NULL DEFAULT 0,
    streak_days    INTEGER NOT NULL DEFAULT 0,
    last_active_date TEXT,
    created_at     TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS sessions (
    id         TEXT PRIMARY KEY,
    user_id    TEXT NOT NULL REFERENCES users(slack_id),
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS songs (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    youtube_url   TEXT NOT NULL,
    youtube_id    TEXT NOT NULL,
    title         TEXT NOT NULL,
    thumbnail_url TEXT,
    added_by      TEXT NOT NULL REFERENCES users(slack_id),
    date          TEXT NOT NULL,
    status        TEXT NOT NULL DEFAULT 'active',
    genre         TEXT,
    created_at    TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(youtube_id, date)
  );

  CREATE TABLE IF NOT EXISTS votes (
    song_id    INTEGER NOT NULL REFERENCES songs(id),
    user_id    TEXT NOT NULL REFERENCES users(slack_id),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (song_id, user_id)
  );

  CREATE TABLE IF NOT EXISTS flags (
    song_id    INTEGER NOT NULL REFERENCES songs(id),
    user_id    TEXT NOT NULL REFERENCES users(slack_id),
    reason     TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (song_id, user_id)
  );

  CREATE TABLE IF NOT EXISTS blacklisted_songs (
    youtube_id  TEXT PRIMARY KEY,
    title       TEXT NOT NULL,
    blocked_by  TEXT NOT NULL REFERENCES users(slack_id),
    blocked_at  TEXT NOT NULL DEFAULT (datetime('now')),
    reason      TEXT
  );

  CREATE TABLE IF NOT EXISTS blocked_genres (
    genre       TEXT PRIMARY KEY,
    blocked_by  TEXT NOT NULL REFERENCES users(slack_id),
    blocked_at  TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS history (
    date        TEXT PRIMARY KEY,
    snapshot    TEXT NOT NULL,
    archived_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS skips (
    song_id    INTEGER NOT NULL REFERENCES songs(id),
    user_id    TEXT NOT NULL REFERENCES users(slack_id),
    iso_week   TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (user_id, iso_week)
  );

  CREATE TABLE IF NOT EXISTS achievements (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id    TEXT NOT NULL REFERENCES users(slack_id),
    type       TEXT NOT NULL,
    earned_at  TEXT NOT NULL DEFAULT (datetime('now'))
  );
`;

export function runMigrations(db: Database) {
  db.exec(SCHEMA_V1);

  const v1 = db.prepare("SELECT version FROM _migrations WHERE version = 1").get();
  if (!v1) {
    db.prepare("INSERT INTO _migrations (version) VALUES (1)").run();
  }

  const v2 = db.prepare("SELECT version FROM _migrations WHERE version = 2").get();
  if (!v2) {
    db.exec(SCHEMA_V2);
    db.prepare("INSERT INTO _migrations (version) VALUES (2)").run();
  }
}
```

**Key decisions:**
- All tables in a single migration version (v2) since they're all created together for the first time.
- `CREATE TABLE IF NOT EXISTS` makes it safe to re-run.
- The version check in `_migrations` prevents re-inserting the version row.
- Table order matters: `users` first (referenced by most other tables), then `sessions`, then `songs` (referenced by `votes`, `flags`, `skips`), then the rest.

**Verify:** `pnpm -r typecheck` passes.

---

## Step 3 — Verify tables are created on server startup

**What:** Start the server and confirm all 10 tables + `_migrations` exist.

**Commands:**

```bash
# Start server (will create DB and run migrations)
pnpm --filter @music-player/server dev
# Wait a few seconds for startup, then Ctrl+C

# Verify tables exist using bun's sqlite CLI
bun -e "
  import { Database } from 'bun:sqlite';
  const db = new Database('./data/music-player.db');
  const tables = db.prepare(\"SELECT name FROM sqlite_master WHERE type='table' ORDER BY name\").all();
  console.log('Tables:', tables.map(t => t.name));
  const fk = db.prepare('PRAGMA foreign_keys').get();
  console.log('Foreign keys enabled:', fk);
  db.close();
"
```

**Expected output should include these 11 tables:**
`_migrations`, `achievements`, `blacklisted_songs`, `blocked_genres`, `flags`, `history`, `sessions`, `skips`, `songs`, `users`, `votes`

**Note:** If the server has been started before, delete the existing DB first to test from scratch:

```bash
rm -f ./data/music-player.db
```

---

## Step 4 — Verify foreign key constraints work

**What:** Test that FK constraints are enforced by attempting invalid inserts.

**Command:**

```bash
bun -e "
  import { Database } from 'bun:sqlite';
  const db = new Database('./data/music-player.db');
  db.exec('PRAGMA foreign_keys = ON');

  // Test 1: Insert a vote referencing non-existent song → should fail
  try {
    db.prepare('INSERT INTO votes (song_id, user_id) VALUES (999, \"fake_user\")').run();
    console.log('ERROR: FK constraint not enforced for votes');
  } catch (e) {
    console.log('PASS: FK constraint enforced for votes -', e.message);
  }

  // Test 2: Insert a session referencing non-existent user → should fail
  try {
    db.prepare(\"INSERT INTO sessions (id, user_id, expires_at) VALUES ('abc', 'nonexistent', '2026-12-31')\").run();
    console.log('ERROR: FK constraint not enforced for sessions');
  } catch (e) {
    console.log('PASS: FK constraint enforced for sessions -', e.message);
  }

  db.close();
"
```

**Expected:** Both inserts should fail with `FOREIGN KEY constraint failed`.

---

## Step 5 — Verify unique constraints work

**What:** Test that the `UNIQUE(youtube_id, date)` constraint on `songs` is enforced.

**Command:**

```bash
bun -e "
  import { Database } from 'bun:sqlite';
  const db = new Database('./data/music-player.db');
  db.exec('PRAGMA foreign_keys = ON');

  // First, create a test user (needed for FK)
  db.prepare(\"INSERT OR IGNORE INTO users (slack_id, display_name) VALUES ('test_user', 'Test')\").run();

  // Insert a song
  db.prepare(\"INSERT INTO songs (youtube_url, youtube_id, title, added_by, date) VALUES ('https://youtube.com/1', 'vid1', 'Song 1', 'test_user', '2026-02-26')\").run();

  // Insert same youtube_id + date → should fail
  try {
    db.prepare(\"INSERT INTO songs (youtube_url, youtube_id, title, added_by, date) VALUES ('https://youtube.com/1', 'vid1', 'Song 1 dup', 'test_user', '2026-02-26')\").run();
    console.log('ERROR: Unique constraint not enforced');
  } catch (e) {
    console.log('PASS: Unique constraint enforced -', e.message);
  }

  // Insert same youtube_id on different date → should succeed
  db.prepare(\"INSERT INTO songs (youtube_url, youtube_id, title, added_by, date) VALUES ('https://youtube.com/1', 'vid1', 'Song 1 next day', 'test_user', '2026-02-27')\").run();
  console.log('PASS: Same video on different date allowed');

  // Test vote uniqueness (composite PK)
  const songId = db.prepare('SELECT id FROM songs LIMIT 1').get().id;
  db.prepare('INSERT INTO votes (song_id, user_id) VALUES (?, \"test_user\")').run(songId);
  try {
    db.prepare('INSERT INTO votes (song_id, user_id) VALUES (?, \"test_user\")').run(songId);
    console.log('ERROR: Vote uniqueness not enforced');
  } catch (e) {
    console.log('PASS: Vote uniqueness enforced -', e.message);
  }

  db.close();
"
```

**Expected:** Duplicate youtube_id+date fails, different date succeeds, duplicate vote fails.

---

## Step 6 — Run typecheck and lint

**Commands:**

```bash
pnpm -r typecheck     # Must pass with zero errors
pnpm -r lint          # Check for lint issues
pnpm lint:fix         # Auto-fix if any
```

**Expected:** All pass with zero errors.

---

## Acceptance Criteria (from spec)

- [ ] All tables created on server startup without errors
- [ ] `pnpm -r typecheck` passes
- [ ] Foreign key constraints enforced (`PRAGMA foreign_keys = ON`)
- [ ] Unique constraints enforced (duplicate vote → error, duplicate youtube_id+date → error)

---

## Files Summary

| Action | File |
|--------|------|
| Modify | `packages/server/src/lib/db.ts` — add `PRAGMA foreign_keys = ON` |
| Modify | `packages/server/src/lib/db-schema.ts` — add `SCHEMA_V2` with all 10 tables + version-2 migration |
