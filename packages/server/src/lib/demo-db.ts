import { Database } from "bun:sqlite";
import { mkdirSync, unlinkSync } from "node:fs";
import { dirname } from "node:path";
import { POINTS_SONG_SUBMITTED, POINTS_VOTE_RECEIVED } from "@music-player/shared";
import { DATABASE_PATH } from "./config.js";
import { setDbName } from "./db.js";
import { runMigrations } from "./db-schema.js";
import {
  DEMO_ACHIEVEMENTS,
  DEMO_FLAGS,
  DEMO_SONGS,
  DEMO_USERS,
  DEMO_VOTES,
} from "./demo-seed-data.js";
import { todayHCM } from "./time.js";

const DEMO_DB_PATH = DATABASE_PATH.replace(/\.db$/, "-demo.db");

let demoDb: Database | null = null;

export function getDemoDb(): Database {
  if (!demoDb) {
    demoDb = openDemoDb();
  }
  return demoDb;
}

function openDemoDb(): Database {
  mkdirSync(dirname(DEMO_DB_PATH), { recursive: true });
  const database = new Database(DEMO_DB_PATH);
  database.exec("PRAGMA journal_mode = WAL");
  database.exec("PRAGMA foreign_keys = ON");
  setDbName(database, "demo");
  runMigrations(database);
  return database;
}

export function resetAndSeedDemoDb(
  realUserId: string,
  realName: string,
  realAvatar: string | null,
): void {
  if (demoDb) {
    demoDb.close();
    demoDb = null;
  }

  // Remove main DB file and SQLite WAL/SHM journal files to avoid stale
  // journal data corrupting the freshly created database.
  for (const suffix of ["", "-wal", "-shm"]) {
    try {
      unlinkSync(`${DEMO_DB_PATH}${suffix}`);
    } catch {
      // File doesn't exist yet
    }
  }

  demoDb = openDemoDb();
  seedDemoData(demoDb, realUserId, realName, realAvatar);
}

function seedDemoData(
  database: Database,
  realUserId: string,
  realName: string,
  realAvatar: string | null,
): void {
  const today = todayHCM();

  const stmtUser = database.prepare(`
    INSERT INTO users (slack_id, display_name, avatar_url, email, is_admin, points, streak_days, last_active_date)
    VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
  `);

  for (const u of DEMO_USERS) {
    stmtUser.run(
      u.slack_id,
      u.display_name,
      u.avatar_url,
      u.email,
      u.is_admin,
      u.points,
      u.streak_days,
      today,
    );
  }

  stmtUser.run(realUserId, realName, realAvatar, null, 0, 25, 1, today);

  const stmtSong = database.prepare(`
    INSERT INTO songs (youtube_url, youtube_id, title, thumbnail_url, added_by, date, status, genre, duration_seconds)
    VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
    RETURNING id
  `);

  const songIds: number[] = [];
  for (const s of DEMO_SONGS) {
    const owner = DEMO_USERS[s.owner_idx];
    const row = stmtSong.get(
      `https://www.youtube.com/watch?v=${s.youtube_id}`,
      s.youtube_id,
      s.title,
      `https://img.youtube.com/vi/${s.youtube_id}/hqdefault.jpg`,
      owner.slack_id,
      today,
      s.status,
      s.genre,
      s.duration_seconds,
    ) as { id: number };
    songIds.push(row.id);
  }

  const stmtVote = database.prepare("INSERT INTO votes (song_id, user_id) VALUES (?1, ?2)");
  for (const [songIdx, voterIdxs] of Object.entries(DEMO_VOTES)) {
    const songId = songIds[Number(songIdx)];
    if (songId === undefined) continue;
    for (const voterIdx of voterIdxs) {
      const voter = DEMO_USERS[voterIdx];
      if (!voter) continue;
      stmtVote.run(songId, voter.slack_id);
    }
  }

  const stmtFlag = database.prepare(
    "INSERT INTO flags (song_id, user_id, reason) VALUES (?1, ?2, ?3)",
  );
  for (const f of DEMO_FLAGS) {
    const songId = songIds[f.song_idx];
    const user = DEMO_USERS[f.user_idx];
    if (songId === undefined || !user) continue;
    stmtFlag.run(songId, user.slack_id, f.reason);
  }

  const stmtPoints = database.prepare(
    "INSERT INTO point_events (user_id, delta, reason, ref_id) VALUES (?1, ?2, ?3, ?4)",
  );
  for (let i = 0; i < DEMO_SONGS.length; i++) {
    const song = DEMO_SONGS[i];
    const owner = DEMO_USERS[song.owner_idx];
    const songId = songIds[i];
    stmtPoints.run(owner.slack_id, POINTS_SONG_SUBMITTED, "song_submitted", String(songId));
    const voteCount = (DEMO_VOTES[i] ?? []).length;
    if (voteCount > 0) {
      stmtPoints.run(
        owner.slack_id,
        voteCount * POINTS_VOTE_RECEIVED,
        "vote_received",
        String(songId),
      );
    }
  }

  const stmtAchievement = database.prepare(
    "INSERT INTO achievements (user_id, type) VALUES (?1, ?2)",
  );
  for (const a of DEMO_ACHIEVEMENTS) {
    const user = DEMO_USERS[a.user_idx];
    if (!user) continue;
    stmtAchievement.run(user.slack_id, a.type);
  }

  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayStr = yesterday.toISOString().slice(0, 10);

  // Store array directly to match production format (reset-scheduler.ts)
  const historySnapshot = JSON.stringify([
    {
      id: 1,
      youtube_id: "CevxZvSJLk8",
      title: "Katy Perry - Roar",
      thumbnail_url: "https://img.youtube.com/vi/CevxZvSJLk8/hqdefault.jpg",
      added_by_name: DEMO_USERS[0].display_name,
      vote_count: 5,
    },
    {
      id: 2,
      youtube_id: "OPf0YbXqDm0",
      title: "Mark Ronson - Uptown Funk ft. Bruno Mars",
      thumbnail_url: "https://img.youtube.com/vi/OPf0YbXqDm0/hqdefault.jpg",
      added_by_name: DEMO_USERS[1].display_name,
      vote_count: 3,
    },
    {
      id: 3,
      youtube_id: "09R8_2nJtjg",
      title: "Maroon 5 - Sugar",
      thumbnail_url: "https://img.youtube.com/vi/09R8_2nJtjg/hqdefault.jpg",
      added_by_name: DEMO_USERS[3].display_name,
      vote_count: 2,
    },
  ]);

  database
    .prepare("INSERT INTO history (date, snapshot) VALUES (?1, ?2)")
    .run(yesterdayStr, historySnapshot);

  const nowPlayingSong = DEMO_SONGS[0];
  const nowPlayingOwner = DEMO_USERS[nowPlayingSong.owner_idx];
  const nowPlayingPayload = JSON.stringify({
    id: songIds[0],
    youtube_id: nowPlayingSong.youtube_id,
    title: nowPlayingSong.title,
    thumbnail_url: `https://img.youtube.com/vi/${nowPlayingSong.youtube_id}/hqdefault.jpg`,
    added_by_name: nowPlayingOwner.display_name,
    vote_count: (DEMO_VOTES[0] ?? []).length,
    duration_seconds: nowPlayingSong.duration_seconds,
  });

  database
    .prepare("INSERT OR REPLACE INTO app_state (key, value) VALUES (?1, ?2)")
    .run("now_playing", nowPlayingPayload);
  database
    .prepare("INSERT OR REPLACE INTO app_state (key, value) VALUES (?1, ?2)")
    .run("now_playing_id", String(songIds[0]));
}
