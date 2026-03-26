import type { Database } from "bun:sqlite";
import { ADMIN_SLACK_ID } from "./config.js";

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

const SCHEMA_V3 = `
  CREATE TABLE IF NOT EXISTS point_events (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id    TEXT NOT NULL REFERENCES users(slack_id),
    delta      INTEGER NOT NULL,
    reason     TEXT NOT NULL,
    ref_id     TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
`;

const SCHEMA_V4 = `
  CREATE TABLE IF NOT EXISTS app_state (
    key    TEXT PRIMARY KEY,
    value  TEXT NOT NULL
  );
`;

const SCHEMA_V5 = `
  ALTER TABLE songs ADD COLUMN duration_seconds INTEGER;
`;

const SCHEMA_V6 = `
  ALTER TABLE sessions ADD COLUMN is_demo INTEGER NOT NULL DEFAULT 0;
`;

const SCHEMA_V7 = `
  ALTER TABLE songs ADD COLUMN played INTEGER NOT NULL DEFAULT 0;
`;

const SCHEMA_V8 = `
  ALTER TABLE songs ADD COLUMN sort_position INTEGER;
`;

const SCHEMA_V9 = `
  CREATE TABLE IF NOT EXISTS feature_requests (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    title        TEXT    NOT NULL,
    description  TEXT    NOT NULL,
    submitted_by TEXT    NOT NULL REFERENCES users(slack_id),
    status       TEXT    NOT NULL DEFAULT 'open',
    created_at   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  );

  CREATE TABLE IF NOT EXISTS feature_request_votes (
    request_id   INTEGER NOT NULL REFERENCES feature_requests(id) ON DELETE CASCADE,
    user_id      TEXT    NOT NULL REFERENCES users(slack_id),
    created_at   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    PRIMARY KEY (request_id, user_id)
  );
`;

const SCHEMA_V10 = `
  CREATE TABLE IF NOT EXISTS user_muted_songs (
    user_id    TEXT NOT NULL REFERENCES users(slack_id),
    youtube_id TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (user_id, youtube_id)
  );
`;

const SCHEMA_V11 = `
  ALTER TABLE votes ADD COLUMN vote_type INTEGER NOT NULL DEFAULT 1;
`;

// V12 runs each ALTER independently so a partial prior run doesn't block the other.
const SCHEMA_V12_ALTERS = [
  "ALTER TABLE songs ADD COLUMN mc_introduction TEXT",
  "ALTER TABLE users ADD COLUMN alias_name TEXT",
];

const SCHEMA_V13 = `
  ALTER TABLE users ADD COLUMN use_generated_avatar INTEGER NOT NULL DEFAULT 0;
`;

const SCHEMA_V14 = `
  ALTER TABLE users ADD COLUMN avatar_style TEXT;
  UPDATE users SET avatar_style = 'fun-emoji' WHERE use_generated_avatar = 1;
`;

const SCHEMA_V15 = `
  ALTER TABLE users ADD COLUMN avatar_seed TEXT;
`;

const SCHEMA_V16 = `
  CREATE TABLE IF NOT EXISTS playback_windows (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    start_time   TEXT    NOT NULL,
    end_time     TEXT    NOT NULL,
    sort_order   INTEGER NOT NULL DEFAULT 0
  );
`;

const SCHEMA_V17 = `
  CREATE TABLE IF NOT EXISTS feature_flags (
    key         TEXT    PRIMARY KEY,
    enabled     INTEGER NOT NULL DEFAULT 1,
    label       TEXT    NOT NULL,
    description TEXT    NOT NULL
  );

  INSERT OR IGNORE INTO feature_flags (key, enabled, label, description)
  VALUES ('lucky_skip', 1, 'Lucky Skip', 'Allow users to skip the current song once per week');
`;

const SCHEMA_V18 = `
  CREATE TABLE IF NOT EXISTS song_reactions (
    song_id    INTEGER NOT NULL REFERENCES songs(id),
    user_id    TEXT    NOT NULL REFERENCES users(slack_id),
    emoji      TEXT    NOT NULL,
    created_at TEXT    NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (song_id, user_id, emoji)
  );
`;

const SCHEMA_V19 = `
  CREATE TABLE IF NOT EXISTS user_playlists (
    id                    INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id               TEXT    NOT NULL REFERENCES users(slack_id),
    name                  TEXT    NOT NULL,
    cover_song_youtube_id TEXT,
    created_at            TEXT    NOT NULL DEFAULT (datetime('now')),
    updated_at            TEXT    NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS user_playlist_songs (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    playlist_id   INTEGER NOT NULL REFERENCES user_playlists(id) ON DELETE CASCADE,
    youtube_id    TEXT    NOT NULL,
    youtube_url   TEXT    NOT NULL,
    title         TEXT    NOT NULL,
    thumbnail_url TEXT,
    added_at      TEXT    NOT NULL DEFAULT (datetime('now')),
    UNIQUE(playlist_id, youtube_id)
  );
`;

const SCHEMA_V20 = `
  CREATE TABLE IF NOT EXISTS feature_flags (
    key         TEXT    PRIMARY KEY,
    enabled     INTEGER NOT NULL DEFAULT 1,
    label       TEXT    NOT NULL,
    description TEXT    NOT NULL
  );

  INSERT OR IGNORE INTO feature_flags (key, enabled, label, description)
  VALUES ('lucky_skip', 1, 'Lucky Skip', 'Allow users to skip the current song once per week');

  INSERT OR IGNORE INTO feature_flags (key, enabled, label, description)
  VALUES ('demo_mode', 0, 'Demo Mode', 'Enable the DevTool page and demo sandbox feature');
`;

export function runMigrations(db: Database): void {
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

  const v3 = db.prepare("SELECT version FROM _migrations WHERE version = 3").get();
  if (!v3) {
    db.exec(SCHEMA_V3);
    db.prepare("INSERT INTO _migrations (version) VALUES (3)").run();
  }

  const v4 = db.prepare("SELECT version FROM _migrations WHERE version = 4").get();
  if (!v4) {
    db.exec(SCHEMA_V4);
    db.prepare("INSERT INTO _migrations (version) VALUES (4)").run();
  }

  const v5 = db.prepare("SELECT version FROM _migrations WHERE version = 5").get();
  if (!v5) {
    db.exec(SCHEMA_V5);
    db.prepare("INSERT INTO _migrations (version) VALUES (5)").run();
  }

  const v6 = db.prepare("SELECT version FROM _migrations WHERE version = 6").get();
  if (!v6) {
    db.exec(SCHEMA_V6);
    db.prepare("INSERT INTO _migrations (version) VALUES (6)").run();
  }

  const v7 = db.prepare("SELECT version FROM _migrations WHERE version = 7").get();
  if (!v7) {
    db.exec(SCHEMA_V7);
    db.prepare("INSERT INTO _migrations (version) VALUES (7)").run();
  }

  const v8 = db.prepare("SELECT version FROM _migrations WHERE version = 8").get();
  if (!v8) {
    db.exec(SCHEMA_V8);
    db.prepare("INSERT INTO _migrations (version) VALUES (8)").run();
  }

  const v9 = db.prepare("SELECT version FROM _migrations WHERE version = 9").get();
  if (!v9) {
    db.exec(SCHEMA_V9);
    db.prepare("INSERT INTO _migrations (version) VALUES (9)").run();
  }

  const v10 = db.prepare("SELECT version FROM _migrations WHERE version = 10").get();
  if (!v10) {
    db.exec(SCHEMA_V10);
    db.prepare("INSERT INTO _migrations (version) VALUES (10)").run();
  }

  const v11 = db.prepare("SELECT version FROM _migrations WHERE version = 11").get();
  if (!v11) {
    db.exec(SCHEMA_V11);
    db.prepare("INSERT INTO _migrations (version) VALUES (11)").run();
  }

  // V12: each ALTER runs independently and tolerates "duplicate column" so it
  // self-heals if a prior run only partially applied (e.g. mc_introduction
  // was added but alias_name was not, yet version 12 was already recorded).
  for (const alter of SCHEMA_V12_ALTERS) {
    try {
      db.exec(alter);
    } catch (err) {
      if (!(err instanceof Error && err.message.includes("duplicate column"))) throw err;
    }
  }
  const v12 = db.prepare("SELECT version FROM _migrations WHERE version = 12").get();
  if (!v12) {
    db.prepare("INSERT INTO _migrations (version) VALUES (12)").run();
  }

  const v13 = db.prepare("SELECT version FROM _migrations WHERE version = 13").get();
  if (!v13) {
    db.exec(SCHEMA_V13);
    db.prepare("INSERT INTO _migrations (version) VALUES (13)").run();
  }

  const v14 = db.prepare("SELECT version FROM _migrations WHERE version = 14").get();
  if (!v14) {
    db.exec(SCHEMA_V14);
    db.prepare("INSERT INTO _migrations (version) VALUES (14)").run();
  }

  const v15 = db.prepare("SELECT version FROM _migrations WHERE version = 15").get();
  if (!v15) {
    db.exec(SCHEMA_V15);
    db.prepare("INSERT INTO _migrations (version) VALUES (15)").run();
  }

  const v16 = db.prepare("SELECT version FROM _migrations WHERE version = 16").get();
  if (!v16) {
    db.exec(SCHEMA_V16);
    db.prepare("INSERT INTO _migrations (version) VALUES (16)").run();
  }

  const v17 = db.prepare("SELECT version FROM _migrations WHERE version = 17").get();
  if (!v17) {
    db.exec(SCHEMA_V17);
    db.prepare("INSERT INTO _migrations (version) VALUES (17)").run();
  }

  const v18 = db.prepare("SELECT version FROM _migrations WHERE version = 18").get();
  if (!v18) {
    db.exec(SCHEMA_V18);
    db.prepare("INSERT INTO _migrations (version) VALUES (18)").run();
  }

  const v19 = db.prepare("SELECT version FROM _migrations WHERE version = 19").get();
  if (!v19) {
    db.exec(SCHEMA_V19);
    db.prepare("INSERT INTO _migrations (version) VALUES (19)").run();
  }

  const v20 = db.prepare("SELECT version FROM _migrations WHERE version = 20").get();
  if (!v20) {
    db.exec(SCHEMA_V20);
    db.prepare("INSERT INTO _migrations (version) VALUES (20)").run();
  }
}

/**
 * Syncs the ADMIN_SLACK_ID environment variable to the database.
 * Runs on every server startup to ensure the super admin role matches the current env.
 */
export function syncAdminRole(db: Database): void {
  if (!ADMIN_SLACK_ID || ADMIN_SLACK_ID === "") {
    console.log("[syncAdminRole] ADMIN_SLACK_ID not set, skipping sync");
    return;
  }

  // Only ensure the ADMIN_SLACK_ID user has admin — do NOT clear other admins.
  // Other users may have been granted admin via the UI (set-admin route) and
  // their toggle must survive server restarts and Docker rebuilds.
  const userExists = db.prepare("SELECT 1 FROM users WHERE slack_id = ?1").get(ADMIN_SLACK_ID);

  if (userExists) {
    const setResult = db
      .prepare("UPDATE users SET is_admin = 1 WHERE slack_id = ?1 AND is_admin = 0")
      .run(ADMIN_SLACK_ID);

    if (setResult.changes > 0) {
      console.log(`[syncAdminRole] Set admin role for ${ADMIN_SLACK_ID}`);
    } else {
      console.log(`[syncAdminRole] User ${ADMIN_SLACK_ID} already has admin role`);
    }
  } else {
    console.log(
      `[syncAdminRole] User ${ADMIN_SLACK_ID} not found in database (will be set on first login)`,
    );
  }
}
