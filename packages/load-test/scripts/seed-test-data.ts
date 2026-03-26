/**
 * Seeds the database with test users and sessions for load testing.
 * Run with: bun run scripts/seed-test-data.ts
 *
 * Uses DATABASE_PATH env or defaults to data/load-test.db (isolated from dev DB).
 * Outputs test-sessions.json with session IDs for k6 to consume.
 */
import { Database } from "bun:sqlite";
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { runMigrations } from "../../../packages/server/src/lib/db-schema.js";

const DB_PATH = process.env.DATABASE_PATH ?? resolve(import.meta.dir, "../../../data/load-test.db");
const USER_COUNT = 200;
const SONGS_PER_USER = 2;

console.log(`Using database: ${DB_PATH}`);

const db = new Database(DB_PATH);
db.exec("PRAGMA journal_mode = WAL");

// Use the server's migration system to create the schema (single source of truth)
runMigrations(db);

interface TestSession {
  userId: string;
  sessionId: string;
  displayName: string;
  isAdmin: boolean;
}

const sessions: TestSession[] = [];
const today = new Date().toISOString().split("T")[0];

const insertUser = db.prepare(
  `INSERT OR IGNORE INTO users (slack_id, display_name, avatar_url, is_admin, created_at)
   VALUES (?, ?, ?, ?, datetime('now'))`,
);

const insertSession = db.prepare(
  `INSERT INTO sessions (id, user_id, expires_at, is_demo)
   VALUES (?, ?, datetime('now', '+7 days'), 0)`,
);

const insertSong = db.prepare(
  `INSERT OR IGNORE INTO songs (youtube_url, youtube_id, title, thumbnail_url, added_by, date, status, played, duration_seconds, created_at)
   VALUES (?, ?, ?, ?, ?, ?, 'active', 0, ?, datetime('now'))`,
);

const txn = db.transaction(() => {
  for (let i = 1; i <= USER_COUNT; i++) {
    const userId = `loadtest-user-${i}`;
    const displayName = `LoadTest User ${i}`;
    const isAdmin = i === 1;
    const sessionId = randomUUID();

    insertUser.run(userId, displayName, `https://placekitten.com/48/48`, isAdmin ? 1 : 0);
    insertSession.run(sessionId, userId);

    sessions.push({ userId, sessionId, displayName, isAdmin });

    for (let s = 1; s <= SONGS_PER_USER; s++) {
      const youtubeId = `lt_${i}_${s}_${Math.random().toString(36).slice(2, 8)}`;
      insertSong.run(
        `https://www.youtube.com/watch?v=${youtubeId}`,
        youtubeId,
        `Load Test Song ${i}-${s}`,
        `https://img.youtube.com/vi/${youtubeId}/mqdefault.jpg`,
        userId,
        today,
        `${180 + Math.floor(Math.random() * 120)}`,
      );
    }
  }
});

txn();

const outputPath = resolve(import.meta.dir, "../test-sessions.json");
await Bun.write(outputPath, JSON.stringify(sessions, null, 2));

console.log(`Seeded ${USER_COUNT} users with ${USER_COUNT * SONGS_PER_USER} songs`);
console.log(`Session data written to: ${outputPath}`);

db.close();
