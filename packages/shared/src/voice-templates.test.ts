import { describe, expect, it } from "vitest";
import {
  VOICE_BOT_CACHE_MAX_SIZE,
  VOICE_BOT_CROSSFADE_DURATION_S,
  VOICE_BOT_CROSSFADE_START_VOLUME,
  VOICE_BOT_DEFAULT_VOLUME,
  VOICE_BOT_MAX_VOLUME,
  VOICE_BOT_SKIP_THRESHOLD_MS,
} from "./constants.js";
import { renderTemplate, VOICE_TEMPLATES } from "./voice-templates.js";

describe("VOICE_TEMPLATES", () => {
  it("has exactly 10 entries", () => {
    expect(VOICE_TEMPLATES).toHaveLength(10);
  });

  it("all template IDs are unique", () => {
    const ids = VOICE_TEMPLATES.map((t) => t.id);
    const unique = new Set(ids);
    expect(unique.size).toBe(ids.length);
  });

  it("all template IDs follow vt-XX pattern", () => {
    for (const template of VOICE_TEMPLATES) {
      expect(template.id).toMatch(/^vt-\d{2}$/);
    }
  });

  it("every template contains both {{song}} and {{user}} placeholders", () => {
    for (const template of VOICE_TEMPLATES) {
      expect(template.template, `${template.id} should contain {{song}}`).toContain("{{song}}");
      expect(template.template, `${template.id} should contain {{user}}`).toContain("{{user}}");
    }
  });

  it("every template is a non-empty string", () => {
    for (const template of VOICE_TEMPLATES) {
      expect(typeof template.template).toBe("string");
      expect(template.template.trim().length, `${template.id} should be non-empty`).toBeGreaterThan(
        0,
      );
    }
  });
});

describe("renderTemplate", () => {
  it("replaces {{song}} placeholder", () => {
    const template = VOICE_TEMPLATES[0];
    const result = renderTemplate(template, "Bohemian Rhapsody", "Alice");
    expect(result).toContain("Bohemian Rhapsody");
    expect(result).not.toContain("{{song}}");
  });

  it("replaces {{user}} placeholder", () => {
    const template = VOICE_TEMPLATES[0];
    const result = renderTemplate(template, "Bohemian Rhapsody", "Alice");
    expect(result).toContain("Alice");
    expect(result).not.toContain("{{user}}");
  });

  it("replaces ALL occurrences of placeholders, not just first", () => {
    const customTemplate = {
      id: "vt-test",
      template: "{{song}} is great! Let me say it again: {{song}}! Thanks {{user}} and {{user}}!",
    };
    const result = renderTemplate(customTemplate, "Yesterday", "Bob");
    expect(result).toBe("Yesterday is great! Let me say it again: Yesterday! Thanks Bob and Bob!");
    expect(result).not.toContain("{{song}}");
    expect(result).not.toContain("{{user}}");
  });

  it("returns original template text when song and user are empty strings", () => {
    const customTemplate = {
      id: "vt-test",
      template: "Now playing {{song}} by {{user}}!",
    };
    const result = renderTemplate(customTemplate, "", "");
    expect(result).toBe("Now playing  by !");
  });

  it("handles special characters in song and user names", () => {
    const template = VOICE_TEMPLATES[0];
    const result = renderTemplate(template, "Rock & Roll <Live>", 'O\'Brien "DJ" $pecial');
    expect(result).toContain("Rock & Roll <Live>");
    expect(result).toContain('O\'Brien "DJ" $pecial');
    expect(result).not.toContain("{{song}}");
    expect(result).not.toContain("{{user}}");
  });
});

describe("voice bot constants", () => {
  it("VOICE_BOT_SKIP_THRESHOLD_MS is 10 seconds", () => {
    expect(VOICE_BOT_SKIP_THRESHOLD_MS).toBe(10_000);
  });

  it("VOICE_BOT_CACHE_MAX_SIZE is 50", () => {
    expect(VOICE_BOT_CACHE_MAX_SIZE).toBe(50);
  });

  it("VOICE_BOT_DEFAULT_VOLUME is 1.0", () => {
    expect(VOICE_BOT_DEFAULT_VOLUME).toBe(1.0);
  });

  it("VOICE_BOT_MAX_VOLUME is 1.5", () => {
    expect(VOICE_BOT_MAX_VOLUME).toBe(1.5);
  });

  it("VOICE_BOT_MAX_VOLUME is greater than VOICE_BOT_DEFAULT_VOLUME", () => {
    expect(VOICE_BOT_MAX_VOLUME).toBeGreaterThan(VOICE_BOT_DEFAULT_VOLUME);
  });

  it("VOICE_BOT_CROSSFADE_DURATION_S is 2 seconds", () => {
    expect(VOICE_BOT_CROSSFADE_DURATION_S).toBe(2);
  });

  it("VOICE_BOT_CROSSFADE_START_VOLUME is 0.2", () => {
    expect(VOICE_BOT_CROSSFADE_START_VOLUME).toBe(0.2);
  });

  it("VOICE_BOT_CROSSFADE_START_VOLUME is less than VOICE_BOT_DEFAULT_VOLUME", () => {
    expect(VOICE_BOT_CROSSFADE_START_VOLUME).toBeLessThan(VOICE_BOT_DEFAULT_VOLUME);
  });
});
