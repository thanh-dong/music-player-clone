/**
 * Seed script for local development/manual testing.
 *
 * Usage:
 *   bun --env-file=../../.env packages/server/src/scripts/seed.ts
 *   bun --env-file=../../.env packages/server/src/scripts/seed.ts --reset
 *
 * --reset  Wipes all seeded data first, then re-seeds.
 */

import { Database } from "bun:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";

// ---------------------------------------------------------------------------
// DB setup (direct — avoids requireEnv for Slack vars in config.ts)
// ---------------------------------------------------------------------------

const DATABASE_PATH = process.env.DATABASE_PATH ?? "../../data/music-player.db";
mkdirSync(dirname(DATABASE_PATH), { recursive: true });

const db = new Database(DATABASE_PATH);
db.exec("PRAGMA journal_mode = WAL");
db.exec("PRAGMA foreign_keys = ON");

// Run migrations inline so the script is self-contained
import { runMigrations } from "../lib/db-schema.js";

runMigrations(db);

// ---------------------------------------------------------------------------
// Seed data
// ---------------------------------------------------------------------------

const TODAY = new Date().toISOString().slice(0, 10); // YYYY-MM-DD

// Real, embeddable YouTube videos
const SONGS = [
  {
    youtube_id: "dZVr4PrSQIA",
    title: "Short Music 1",
    genre: "vpop",
    duration_seconds: 3600,
  },
  {
    youtube_id: "M-mtdN6R3bQ",
    title: "Short Music 2",
    genre: "vpop",
    duration_seconds: 3480,
  },
  {
    youtube_id: "DmH6YPWhaDY",
    title: "Short Music 3",
    genre: "vpop",
    duration_seconds: 4200,
  },
  {
    youtube_id: "puR-YEKZDGY",
    title: "Short Music 4",
    genre: "vpop",
    duration_seconds: 3900,
  },
  {
    youtube_id: "ccn1S7hptWY",
    title: "Short Music 5",
    genre: "vpop",
    duration_seconds: 3300,
  },
] as const;

const USERS = [
  {
    slack_id: "USEED001",
    display_name: "Alice Dev",
    avatar_url: "https://i.pravatar.cc/150?u=alice",
    email: "alice@example.com",
    is_admin: 1,
    points: 120,
    streak_days: 5,
  },
  {
    slack_id: "USEED002",
    display_name: "Bob Dev",
    avatar_url: "https://i.pravatar.cc/150?u=bob",
    email: "bob@example.com",
    is_admin: 0,
    points: 75,
    streak_days: 3,
  },
  {
    slack_id: "USEED003",
    display_name: "Carol Dev",
    avatar_url: "https://i.pravatar.cc/150?u=carol",
    email: "carol@example.com",
    is_admin: 0,
    points: 40,
    streak_days: 1,
  },
  {
    slack_id: "USEED004",
    display_name: "Dave Dev",
    avatar_url: "https://i.pravatar.cc/150?u=dave",
    email: "dave@example.com",
    is_admin: 0,
    points: 10,
    streak_days: 0,
  },
] as const;

// Which user adds which song (by index into USERS / SONGS arrays)
const SONG_OWNERS: Record<number, number> = { 0: 0, 1: 1, 2: 2, 3: 0, 4: 1 };

// vote[song_index] = [user_indexes who voted]
const VOTES: Record<number, number[]> = {
  0: [1, 2, 2], // 3 votes — rank 1
  1: [0, 2], // 2 votes — rank 2
  2: [0, 2], // 2 votes — rank 3 (tiebreak by created_at)
  3: [1], // 1 vote  — rank 4
  4: [], // 0 votes — rank 5
};

// ---------------------------------------------------------------------------
// Reset helper
// ---------------------------------------------------------------------------

function resetSeedData(): void {
  console.log("Resetting seed data...");
  const userIds = USERS.map((u) => `'${u.slack_id}'`).join(",");

  // Delete all rows referencing seed songs (votes/flags/skips from ANY user on seed songs)
  db.exec(
    `DELETE FROM votes WHERE song_id IN (SELECT id FROM songs WHERE added_by IN (${userIds}))`,
  );
  db.exec(
    `DELETE FROM flags WHERE song_id IN (SELECT id FROM songs WHERE added_by IN (${userIds}))`,
  );
  db.exec(
    `DELETE FROM skips WHERE song_id IN (SELECT id FROM songs WHERE added_by IN (${userIds}))`,
  );
  // Delete all rows referencing seed users (votes/flags/skips BY seed users on any song)
  db.exec(`DELETE FROM votes WHERE user_id IN (${userIds})`);
  db.exec(`DELETE FROM flags WHERE user_id IN (${userIds})`);
  db.exec(`DELETE FROM skips WHERE user_id IN (${userIds})`);
  db.exec(`DELETE FROM point_events WHERE user_id IN (${userIds})`);
  db.exec(`DELETE FROM achievements WHERE user_id IN (${userIds})`);
  db.exec(`DELETE FROM songs WHERE added_by IN (${userIds})`);
  db.exec(`DELETE FROM blacklisted_songs WHERE blocked_by IN (${userIds})`);
  db.exec(`DELETE FROM blocked_genres WHERE blocked_by IN (${userIds})`);
  db.exec(`DELETE FROM sessions WHERE user_id IN (${userIds})`);
  db.exec(`DELETE FROM users WHERE slack_id IN (${userIds})`);
  db.exec("DELETE FROM app_state WHERE key = 'now_playing'");
  // Remove history snapshots seeded for past dates (keep today's if any)
  db.exec(`DELETE FROM history WHERE date != '${TODAY}'`);
}

// ---------------------------------------------------------------------------
// Main seed
// ---------------------------------------------------------------------------

const reset = process.argv.includes("--reset");
if (reset) resetSeedData();

// Insert users
const stmtUser = db.prepare(`
  INSERT OR IGNORE INTO users
    (slack_id, display_name, avatar_url, email, is_admin, points, streak_days, last_active_date)
  VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
`);

for (const u of USERS) {
  stmtUser.run(
    u.slack_id,
    u.display_name,
    u.avatar_url,
    u.email,
    u.is_admin,
    u.points,
    u.streak_days,
    TODAY,
  );
}
console.log(`Inserted ${USERS.length} users`);

// Insert songs
const stmtSong = db.prepare(`
  INSERT OR IGNORE INTO songs
    (youtube_url, youtube_id, title, thumbnail_url, added_by, date, status, genre, duration_seconds)
  VALUES (?1, ?2, ?3, ?4, ?5, ?6, 'active', ?7, ?8)
  RETURNING id
`);

const songIds: number[] = [];
for (let i = 0; i < SONGS.length; i++) {
  const s = SONGS[i];
  const ownerIdx = SONG_OWNERS[i] ?? 0;
  const addedBy = USERS[ownerIdx].slack_id;
  const youtubeUrl = `https://www.youtube.com/watch?v=${s.youtube_id}`;
  const thumbnailUrl = `https://img.youtube.com/vi/${s.youtube_id}/hqdefault.jpg`;

  const row = stmtSong.get(
    youtubeUrl,
    s.youtube_id,
    s.title,
    thumbnailUrl,
    addedBy,
    TODAY,
    s.genre,
    s.duration_seconds,
  ) as { id: number } | null;

  if (row) {
    songIds.push(row.id);
  } else {
    // Already exists — fetch the id
    const existing = db
      .prepare("SELECT id FROM songs WHERE youtube_id = ?1 AND date = ?2")
      .get(s.youtube_id, TODAY) as { id: number };
    songIds.push(existing.id);
  }
}
console.log(`Inserted ${SONGS.length} songs`);

// Insert votes
const stmtVote = db.prepare(`
  INSERT OR IGNORE INTO votes (song_id, user_id) VALUES (?1, ?2)
`);

let totalVotes = 0;
for (const [songIdx, voterIdxs] of Object.entries(VOTES)) {
  const songId = songIds[Number(songIdx)];
  if (songId === undefined) continue;
  for (const voterIdx of voterIdxs) {
    const userId = USERS[voterIdx]?.slack_id;
    if (!userId) continue;
    stmtVote.run(songId, userId);
    totalVotes++;
  }
}
console.log(`Inserted ${totalVotes} votes`);

// Insert point_events for songs submitted and votes received
const stmtPoints = db.prepare(`
  INSERT INTO point_events (user_id, delta, reason, ref_id)
  VALUES (?1, ?2, ?3, ?4)
`);

const POINTS_SONG_SUBMITTED = 5;
const POINTS_VOTE_RECEIVED = 2;

for (let i = 0; i < SONGS.length; i++) {
  const ownerIdx = SONG_OWNERS[i] ?? 0;
  const userId = USERS[ownerIdx].slack_id;
  const songId = songIds[i];

  stmtPoints.run(userId, POINTS_SONG_SUBMITTED, "song_submitted", String(songId));

  const voteCount = (VOTES[i] ?? []).length;
  if (voteCount > 0) {
    stmtPoints.run(userId, voteCount * POINTS_VOTE_RECEIVED, "vote_received", String(songId));
  }
}
console.log("Inserted point events");

// Set now-playing to the top-voted song (song 0)
const nowPlayingSong = SONGS[0];
const nowPlayingId = songIds[0];
const nowPlayingOwner = USERS[SONG_OWNERS[0] ?? 0];

db.prepare("INSERT OR REPLACE INTO app_state (key, value) VALUES ('now_playing', ?1)").run(
  JSON.stringify({
    id: nowPlayingId,
    youtube_id: nowPlayingSong.youtube_id,
    title: nowPlayingSong.title,
    thumbnail_url: `https://img.youtube.com/vi/${nowPlayingSong.youtube_id}/hqdefault.jpg`,
    added_by_name: nowPlayingOwner.display_name,
    vote_count: VOTES[0]?.length ?? 0,
    duration_seconds: nowPlayingSong.duration_seconds,
  }),
);
console.log(`Set now_playing to: ${nowPlayingSong.title}`);

// ---------------------------------------------------------------------------
// History snapshots (past dates for testing the History page)
// ---------------------------------------------------------------------------

function pastDate(daysAgo: number): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return d.toISOString().slice(0, 10);
}

// Each entry is a full HistorySnapshot stored as JSON in the history table.
// Songs are listed in rank order (rank 1 = most votes).
const HISTORY_SNAPSHOTS: Array<{
  daysAgo: number;
  songs: Array<{ songIdx: number; ownerIdx: number; votes: number }>;
}> = [
  {
    daysAgo: 1,
    songs: [
      { songIdx: 2, ownerIdx: 2, votes: 4 }, // rank 1
      { songIdx: 0, ownerIdx: 0, votes: 3 }, // rank 2
      { songIdx: 4, ownerIdx: 1, votes: 2 }, // rank 3
      { songIdx: 3, ownerIdx: 0, votes: 1 }, // rank 4
      { songIdx: 1, ownerIdx: 1, votes: 0 }, // rank 5
    ],
  },
  {
    daysAgo: 2,
    songs: [
      { songIdx: 1, ownerIdx: 1, votes: 5 }, // rank 1
      { songIdx: 3, ownerIdx: 3, votes: 3 }, // rank 2
      { songIdx: 0, ownerIdx: 0, votes: 2 }, // rank 3
      { songIdx: 2, ownerIdx: 2, votes: 1 }, // rank 4
    ],
  },
  {
    daysAgo: 3,
    songs: [
      { songIdx: 4, ownerIdx: 1, votes: 6 }, // rank 1
      { songIdx: 0, ownerIdx: 0, votes: 4 }, // rank 2
      { songIdx: 1, ownerIdx: 1, votes: 2 }, // rank 3
      { songIdx: 2, ownerIdx: 2, votes: 2 }, // rank 4 (tiebreak)
      { songIdx: 3, ownerIdx: 3, votes: 1 }, // rank 5
    ],
  },
  {
    daysAgo: 7,
    songs: [
      { songIdx: 3, ownerIdx: 3, votes: 3 }, // rank 1
      { songIdx: 1, ownerIdx: 1, votes: 2 }, // rank 2
      { songIdx: 4, ownerIdx: 0, votes: 1 }, // rank 3
    ],
  },
  {
    daysAgo: 14,
    songs: [
      { songIdx: 0, ownerIdx: 0, votes: 7 }, // rank 1
      { songIdx: 2, ownerIdx: 2, votes: 5 }, // rank 2
      { songIdx: 4, ownerIdx: 1, votes: 4 }, // rank 3
      { songIdx: 1, ownerIdx: 1, votes: 2 }, // rank 4
      { songIdx: 3, ownerIdx: 3, votes: 0 }, // rank 5
    ],
  },
];

const stmtHistory = db.prepare(`
  INSERT OR REPLACE INTO history (date, snapshot) VALUES (?1, ?2)
`);

let historyCount = 0;
for (const entry of HISTORY_SNAPSHOTS) {
  const date = pastDate(entry.daysAgo);
  const songs = entry.songs.map((s, i) => ({
    id: songIds[s.songIdx],
    rank: i + 1,
    youtube_id: SONGS[s.songIdx].youtube_id,
    title: SONGS[s.songIdx].title,
    thumbnail_url: `https://img.youtube.com/vi/${SONGS[s.songIdx].youtube_id}/hqdefault.jpg`,
    added_by_name: USERS[s.ownerIdx].display_name,
    vote_count: s.votes,
    created_at: new Date().toISOString(),
    duration_seconds: SONGS[s.songIdx].duration_seconds,
  }));
  const snapshot = JSON.stringify(songs);
  stmtHistory.run(date, snapshot);
  historyCount++;
}
console.log(`Inserted ${historyCount} history snapshots`);

db.close();
console.log("\nSeed complete.");
console.log(`  Users:    ${USERS.length}`);
console.log(`  Songs:    ${SONGS.length} (date: ${TODAY})`);
console.log(`  Votes:    ${totalVotes}`);
console.log(`  History:  ${historyCount} snapshots`);
console.log("\nTest user IDs (use for session lookup):");
for (const u of USERS) {
  console.log(`  ${u.display_name.padEnd(12)}  slack_id=${u.slack_id}  admin=${u.is_admin === 1}`);
}
