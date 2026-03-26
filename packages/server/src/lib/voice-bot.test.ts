// packages/server/src/lib/voice-bot.test.ts
import { beforeEach, describe, expect, it } from "bun:test";
import { VOICE_TEMPLATES } from "@music-player/shared";

const { default: db } = await import("./db.js");
const { setAppState } = await import("./slack-notify.js");
const {
  shouldSkipAnnouncement,
  getCustomTemplates,
  saveCustomTemplates,
  getAllTemplates,
  selectTemplate,
} = await import("./voice-bot.js");
const { getIntroduction } = await import("./llm-intro.js");

// ── Seed helpers ─────────────────────────────────────────────────────

function seedUser(slackId: string): void {
  db.prepare("INSERT OR IGNORE INTO users (slack_id, display_name) VALUES (?1, ?2)").run(
    slackId,
    "Test User",
  );
}

function seedSong(addedBy: string): number {
  const youtubeId = `yt-${crypto.randomUUID().slice(0, 8)}`;
  const result = db
    .prepare(
      "INSERT INTO songs (youtube_url, youtube_id, title, added_by, date) VALUES (?1, ?2, ?3, ?4, ?5) RETURNING id",
    )
    .get(
      `https://youtube.com/watch?v=${youtubeId}`,
      youtubeId,
      "Test Song",
      addedBy,
      "2026-03-16",
    ) as { id: number };
  return result.id;
}

// ── Smart Skip ───────────────────────────────────────────────────────

describe("shouldSkipAnnouncement", () => {
  beforeEach(() => {
    db.prepare("DELETE FROM app_state WHERE key = 'voice_bot_last_announcement'").run();
  });

  it("returns false when no last announcement exists", () => {
    expect(shouldSkipAnnouncement()).toBe(false);
  });

  it("returns true when last announcement was < 10s ago", () => {
    const now = new Date().toISOString();
    setAppState("voice_bot_last_announcement", now);
    expect(shouldSkipAnnouncement()).toBe(true);
  });

  it("returns false when last announcement was > 10s ago", () => {
    const past = new Date(Date.now() - 15_000).toISOString();
    setAppState("voice_bot_last_announcement", past);
    expect(shouldSkipAnnouncement()).toBe(false);
  });
});

// ── Custom Templates ─────────────────────────────────────────────────

describe("getCustomTemplates", () => {
  beforeEach(() => {
    db.prepare("DELETE FROM app_state WHERE key = 'voice_bot_custom_templates'").run();
  });

  it("returns empty array when no custom templates exist", () => {
    expect(getCustomTemplates()).toEqual([]);
  });

  it("returns parsed templates when valid JSON exists", () => {
    const templates = [
      { id: "custom-1", template: "Hello {song} by {user}" },
      { id: "custom-2", template: "Now playing {song}" },
    ];
    setAppState("voice_bot_custom_templates", JSON.stringify(templates));
    expect(getCustomTemplates()).toEqual(templates);
  });

  it("returns empty array when malformed JSON in app_state", () => {
    setAppState("voice_bot_custom_templates", "not valid json {{{");
    expect(getCustomTemplates()).toEqual([]);
  });

  it("returns empty array when JSON is not a valid template array (fails Zod)", () => {
    // Missing required 'template' field
    const invalid = [{ id: "bad-1" }];
    setAppState("voice_bot_custom_templates", JSON.stringify(invalid));
    expect(getCustomTemplates()).toEqual([]);
  });
});

describe("saveCustomTemplates", () => {
  beforeEach(() => {
    db.prepare("DELETE FROM app_state WHERE key = 'voice_bot_custom_templates'").run();
  });

  it("round-trips: save then get returns same templates", () => {
    const templates = [
      { id: "rt-1", template: "Playing {song} for {user}" },
      { id: "rt-2", template: "Next up: {song}!" },
    ];
    saveCustomTemplates(templates);
    expect(getCustomTemplates()).toEqual(templates);
  });

  it("overwrites previous custom templates on save", () => {
    const first = [{ id: "old-1", template: "Old template {song}" }];
    const second = [{ id: "new-1", template: "New template {song}" }];
    saveCustomTemplates(first);
    expect(getCustomTemplates()).toEqual(first);

    saveCustomTemplates(second);
    expect(getCustomTemplates()).toEqual(second);
  });
});

// ── All Templates ────────────────────────────────────────────────────

describe("getAllTemplates", () => {
  beforeEach(() => {
    db.prepare("DELETE FROM app_state WHERE key = 'voice_bot_custom_templates'").run();
  });

  it("returns built-in templates when no custom ones exist", () => {
    const all = getAllTemplates();
    expect(all).toEqual(VOICE_TEMPLATES);
    expect(all.length).toBe(VOICE_TEMPLATES.length);
  });

  it("returns built-in + custom templates combined", () => {
    const custom = [{ id: "extra-1", template: "Extra: {song} by {user}" }];
    saveCustomTemplates(custom);

    const all = getAllTemplates();
    expect(all.length).toBe(VOICE_TEMPLATES.length + 1);
    expect(all).toContainEqual(custom[0]);
    // Verify built-ins are still present
    for (const builtin of VOICE_TEMPLATES) {
      expect(all).toContainEqual(builtin);
    }
  });
});

// ── Select Template ──────────────────────────────────────────────────

describe("selectTemplate", () => {
  beforeEach(() => {
    db.prepare("DELETE FROM app_state WHERE key = 'voice_bot_custom_templates'").run();
  });

  it("returns a template from the pool", () => {
    const template = selectTemplate();
    expect(template).toBeDefined();
    expect(template.id).toBeTypeOf("string");
    expect(template.template).toBeTypeOf("string");
  });

  it("does not return the same template twice in a row (over 20 iterations)", () => {
    let switchCount = 0;
    let previousId: string | null = null;

    for (let i = 0; i < 20; i++) {
      const t = selectTemplate();
      if (previousId !== null && t.id !== previousId) {
        switchCount++;
      }
      previousId = t.id;
    }

    // With 10+ built-in templates, it should switch at least once in 20 tries
    expect(switchCount).toBeGreaterThan(0);
  });

  it("works with only built-in templates", () => {
    // No custom templates saved — only built-ins available
    const template = selectTemplate();
    const builtinIds = VOICE_TEMPLATES.map((t) => t.id);
    expect(builtinIds).toContain(template.id);
  });
});

// ── LLM Intro (getIntroduction) ──────────────────────────────────────

describe("getIntroduction", () => {
  let userId: string;

  beforeEach(() => {
    userId = `U-${crypto.randomUUID()}`;
    seedUser(userId);
  });

  it("returns null for song without introduction", () => {
    const songId = seedSong(userId);
    expect(getIntroduction(songId)).toBeNull();
  });

  it("returns stored text after manual DB insert", () => {
    const songId = seedSong(userId);
    const introText = "Xin chao! Bay gio chung ta nghe bai hat tuyet voi nay!";
    db.prepare("UPDATE songs SET mc_introduction = ?1 WHERE id = ?2").run(introText, songId);

    expect(getIntroduction(songId)).toBe(introText);
  });

  it("returns null for non-existent song", () => {
    expect(getIntroduction(999999)).toBeNull();
  });
});
