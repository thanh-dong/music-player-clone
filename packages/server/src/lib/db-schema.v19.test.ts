import { describe, expect, it } from "bun:test";

const { default: db } = await import("./db.js");

describe("V19 migration — user_playlists tables", () => {
  it("creates user_playlists table", () => {
    const row = db
      .prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name='user_playlists'`)
      .get();
    expect(row).not.toBeNull();
  });

  it("creates user_playlist_songs table", () => {
    const row = db
      .prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name='user_playlist_songs'`)
      .get();
    expect(row).not.toBeNull();
  });

  it("enforces UNIQUE(playlist_id, youtube_id) on user_playlist_songs", () => {
    db.prepare(
      `INSERT OR IGNORE INTO users (slack_id, display_name) VALUES ('test-v19', 'Test V19')`,
    ).run();

    const playlist = db
      .prepare(
        `INSERT INTO user_playlists (user_id, name) VALUES ('test-v19', 'Test') RETURNING id`,
      )
      .get() as { id: number };

    db.prepare(
      `INSERT INTO user_playlist_songs (playlist_id, youtube_id, youtube_url, title)
       VALUES (?1, 'dup-test', 'https://youtube.com/watch?v=dup-test', 'Dup Test')`,
    ).run(playlist.id);

    expect(() => {
      db.prepare(
        `INSERT INTO user_playlist_songs (playlist_id, youtube_id, youtube_url, title)
         VALUES (?1, 'dup-test', 'https://youtube.com/watch?v=dup-test', 'Dup Test')`,
      ).run(playlist.id);
    }).toThrow();

    db.prepare(`DELETE FROM user_playlists WHERE id = ?1`).run(playlist.id);
    db.prepare(`DELETE FROM users WHERE slack_id = 'test-v19'`).run();
  });

  it("cascades delete from playlist to songs", () => {
    db.prepare(
      `INSERT OR IGNORE INTO users (slack_id, display_name) VALUES ('test-v19b', 'Test V19b')`,
    ).run();

    const playlist = db
      .prepare(
        `INSERT INTO user_playlists (user_id, name) VALUES ('test-v19b', 'Cascade') RETURNING id`,
      )
      .get() as { id: number };

    db.prepare(
      `INSERT INTO user_playlist_songs (playlist_id, youtube_id, youtube_url, title)
       VALUES (?1, 'cascade-song', 'https://youtube.com/watch?v=cascade-song', 'Cascade')`,
    ).run(playlist.id);

    db.prepare(`DELETE FROM user_playlists WHERE id = ?1`).run(playlist.id);

    const songs = db
      .prepare(`SELECT id FROM user_playlist_songs WHERE playlist_id = ?1`)
      .all(playlist.id);
    expect(songs.length).toBe(0);

    db.prepare(`DELETE FROM users WHERE slack_id = 'test-v19b'`).run();
  });
});
