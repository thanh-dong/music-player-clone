import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";

// We need to mock config BEFORE importing youtube.ts
// Save original env
const origApiKey = process.env.YOUTUBE_API_KEY;
const originalFetch = global.fetch;

describe("fetchVideoMetadata", () => {
  afterEach(() => {
    global.fetch = originalFetch;
    if (origApiKey !== undefined) {
      process.env.YOUTUBE_API_KEY = origApiKey;
    } else {
      delete process.env.YOUTUBE_API_KEY;
    }
  });

  describe("with YOUTUBE_API_KEY set", () => {
    beforeEach(() => {
      process.env.YOUTUBE_API_KEY = "test-api-key";
    });

    it("returns null when video not found (empty items)", async () => {
      global.fetch = mock(async (url: string | URL | Request) => {
        const urlStr = url.toString();
        if (urlStr.includes("googleapis.com")) {
          return new Response(JSON.stringify({ items: [] }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        return new Response("", { status: 404 });
      }) as unknown as typeof fetch;

      const { fetchVideoMetadata } = await import("./youtube.js");
      const result = await fetchVideoMetadata("notfound1234");

      expect(result).toBeNull();
    });

    it("falls back to oEmbed when Data API fails", async () => {
      global.fetch = mock(async (url: string | URL | Request) => {
        const urlStr = url.toString();
        if (urlStr.includes("googleapis.com")) {
          return new Response("", { status: 500 });
        }
        if (urlStr.includes("youtube.com/oembed")) {
          return new Response(
            JSON.stringify({
              title: "Fallback Title",
              thumbnail_url: "https://i.ytimg.com/vi/fall/hqdefault.jpg",
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        return new Response("", { status: 404 });
      }) as unknown as typeof fetch;

      const { fetchVideoMetadata } = await import("./youtube.js");
      const result = await fetchVideoMetadata("fallback1234");

      expect(result).not.toBeNull();
      expect(result?.title).toBe("Fallback Title");
      expect(result?.embeddable).toBeNull();
      expect(result?.duration_seconds).toBeNull();
    });
  });

  describe("without YOUTUBE_API_KEY", () => {
    beforeEach(() => {
      delete process.env.YOUTUBE_API_KEY;
    });

    it("uses oEmbed and returns null for embeddable/duration", async () => {
      global.fetch = mock(async (url: string | URL | Request) => {
        const urlStr = url.toString();
        if (urlStr.includes("youtube.com/oembed")) {
          return new Response(
            JSON.stringify({
              title: "oEmbed Title",
              thumbnail_url: "https://i.ytimg.com/vi/oemb/hqdefault.jpg",
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        return new Response("", { status: 404 });
      }) as unknown as typeof fetch;

      const { fetchVideoMetadata } = await import("./youtube.js");
      const result = await fetchVideoMetadata("oembed123456");

      expect(result).not.toBeNull();
      expect(result?.title).toBe("oEmbed Title");
      expect(result?.embeddable).toBeNull();
      expect(result?.duration_seconds).toBeNull();
      expect(result?.category).toBeNull();
    });

    it("returns null when oEmbed returns 404", async () => {
      global.fetch = mock(async () => {
        return new Response("", { status: 404 });
      }) as unknown as typeof fetch;

      const { fetchVideoMetadata } = await import("./youtube.js");
      const result = await fetchVideoMetadata("gone12345678");

      expect(result).toBeNull();
    });
  });
});

describe("parseISO8601Duration", () => {
  it("parses PT3M45S to 225 seconds", async () => {
    const { parseISO8601Duration } = await import("./youtube.js");
    expect(parseISO8601Duration("PT3M45S")).toBe(225);
  });

  it("parses PT1H2M3S to 3723 seconds", async () => {
    const { parseISO8601Duration } = await import("./youtube.js");
    expect(parseISO8601Duration("PT1H2M3S")).toBe(3723);
  });

  it("parses PT5M to 300 seconds", async () => {
    const { parseISO8601Duration } = await import("./youtube.js");
    expect(parseISO8601Duration("PT5M")).toBe(300);
  });

  it("parses PT30S to 30 seconds", async () => {
    const { parseISO8601Duration } = await import("./youtube.js");
    expect(parseISO8601Duration("PT30S")).toBe(30);
  });

  it("returns 0 for unparseable duration", async () => {
    const { parseISO8601Duration } = await import("./youtube.js");
    expect(parseISO8601Duration("invalid")).toBe(0);
  });
});

import {
  _setActiveKeys,
  getApiKey,
  hasAvailableKeys,
  markKeyExhausted,
  resetApiKeys,
  withKeyRotation,
} from "./youtube.js";

describe("key rotation", () => {
  beforeEach(() => {
    resetApiKeys();
  });

  it("getApiKey() returns first key from multi-key list", () => {
    _setActiveKeys(["key-a", "key-b", "key-c"]);
    expect(getApiKey()).toBe("key-a");
  });

  it("markKeyExhausted() causes getApiKey() to return next key", () => {
    _setActiveKeys(["key-a", "key-b", "key-c"]);
    markKeyExhausted("key-a");
    expect(getApiKey()).toBe("key-b");
  });

  it("when all keys exhausted, getApiKey() returns empty string", () => {
    _setActiveKeys(["key-a", "key-b"]);
    markKeyExhausted("key-a");
    markKeyExhausted("key-b");
    expect(getApiKey()).toBe("");
  });

  it("resetApiKeys() restores all keys", () => {
    _setActiveKeys(["key-a", "key-b"]);
    markKeyExhausted("key-a");
    markKeyExhausted("key-b");
    resetApiKeys();
    expect(getApiKey()).toBe("key-a");
  });

  it("hasAvailableKeys() returns false when all exhausted", () => {
    _setActiveKeys(["key-a"]);
    expect(hasAvailableKeys()).toBe(true);
    markKeyExhausted("key-a");
    expect(hasAvailableKeys()).toBe(false);
  });

  it("withKeyRotation retries with next key on quota error", async () => {
    _setActiveKeys(["key-a", "key-b", "key-c"]);
    const calls: string[] = [];

    const result = await withKeyRotation(
      async (apiKey) => {
        calls.push(apiKey);
        if (apiKey === "key-a" || apiKey === "key-b") {
          throw new Error("quota exceeded");
        }
        return "success";
      },
      (err) => err instanceof Error && err.message === "quota exceeded",
    );

    expect(result).toBe("success");
    expect(calls).toEqual(["key-a", "key-b", "key-c"]);
  });

  it("withKeyRotation throws when all keys exhausted", async () => {
    _setActiveKeys(["key-a", "key-b"]);

    await expect(
      withKeyRotation(
        async () => {
          throw new Error("quota exceeded");
        },
        (err) => err instanceof Error && err.message === "quota exceeded",
      ),
    ).rejects.toThrow("all keys exhausted");
  });

  it("withKeyRotation rethrows non-quota errors immediately", async () => {
    _setActiveKeys(["key-a", "key-b"]);

    await expect(
      withKeyRotation(
        async () => {
          throw new Error("network error");
        },
        (err) => err instanceof Error && err.message === "quota exceeded",
      ),
    ).rejects.toThrow("network error");
  });
});
