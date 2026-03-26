import { describe, expect, it } from "bun:test";

const {
  PORT,
  INTERNAL_API_SECRET,
  DATABASE_PATH,
  SLACK_CLIENT_ID,
  SLACK_CLIENT_SECRET,
  SLACK_REDIRECT_URI,
  SESSION_SECRET,
  WEB_APP_URL,
  ADMIN_SLACK_ID,
  YOUTUBE_API_KEY,
  SERVER_IDLE_TIMEOUT_SECONDS,
  SLACK_SIGNING_SECRET,
  SLACK_BOT_TOKEN,
  SLACK_MUSIC_CHANNEL_ID,
} = await import("./config.js");

describe("config exports", () => {
  it("PORT is a positive integer", () => {
    expect(typeof PORT).toBe("number");
    expect(Number.isInteger(PORT)).toBe(true);
    expect(PORT).toBeGreaterThan(0);
  });

  it("INTERNAL_API_SECRET is a non-empty string", () => {
    expect(typeof INTERNAL_API_SECRET).toBe("string");
    expect(INTERNAL_API_SECRET.length).toBeGreaterThan(0);
  });

  it("DATABASE_PATH is a string", () => {
    expect(typeof DATABASE_PATH).toBe("string");
    expect(DATABASE_PATH.length).toBeGreaterThan(0);
  });

  it("SLACK_CLIENT_ID is a non-empty string", () => {
    expect(typeof SLACK_CLIENT_ID).toBe("string");
    expect(SLACK_CLIENT_ID.length).toBeGreaterThan(0);
  });

  it("SLACK_CLIENT_SECRET is a non-empty string", () => {
    expect(typeof SLACK_CLIENT_SECRET).toBe("string");
    expect(SLACK_CLIENT_SECRET.length).toBeGreaterThan(0);
  });

  it("SLACK_REDIRECT_URI is a non-empty string", () => {
    expect(typeof SLACK_REDIRECT_URI).toBe("string");
    expect(SLACK_REDIRECT_URI.length).toBeGreaterThan(0);
  });

  it("SESSION_SECRET is a string", () => {
    expect(typeof SESSION_SECRET).toBe("string");
  });

  it("WEB_APP_URL is a string with a URL-like format", () => {
    expect(typeof WEB_APP_URL).toBe("string");
    expect(WEB_APP_URL).toMatch(/^https?:\/\//);
  });

  it("ADMIN_SLACK_ID is a string", () => {
    expect(typeof ADMIN_SLACK_ID).toBe("string");
  });

  it("YOUTUBE_API_KEY is a string", () => {
    expect(typeof YOUTUBE_API_KEY).toBe("string");
  });

  it("SERVER_IDLE_TIMEOUT_SECONDS is 0 (disabled for long audio streams)", () => {
    expect(typeof SERVER_IDLE_TIMEOUT_SECONDS).toBe("number");
    expect(SERVER_IDLE_TIMEOUT_SECONDS).toBe(0);
  });

  it("SLACK_SIGNING_SECRET is a string", () => {
    expect(typeof SLACK_SIGNING_SECRET).toBe("string");
  });

  it("SLACK_BOT_TOKEN is a string", () => {
    expect(typeof SLACK_BOT_TOKEN).toBe("string");
  });

  it("SLACK_MUSIC_CHANNEL_ID is a string", () => {
    expect(typeof SLACK_MUSIC_CHANNEL_ID).toBe("string");
  });
});
