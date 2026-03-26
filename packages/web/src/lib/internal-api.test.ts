import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fetchMock = vi.fn();

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
  fetchMock.mockReset();
});

async function loadModule(): Promise<typeof import("./internal-api.js")> {
  return import("./internal-api.js");
}

describe("forwardToServer", () => {
  it("sends POST with correct URL, headers, and JSON body", async () => {
    vi.stubEnv("INTERNAL_API_SECRET", "test-secret");
    vi.stubEnv("SERVER_INTERNAL_URL", "http://localhost:9999");

    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve({ success: true, data: { id: 1 } }),
    });

    const { forwardToServer } = await loadModule();
    await forwardToServer("/songs/add", { youtube_url: "https://youtu.be/abc" });

    expect(fetchMock).toHaveBeenCalledWith("http://localhost:9999/internal/songs/add", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Internal-Secret": "test-secret",
      },
      body: JSON.stringify({ youtube_url: "https://youtu.be/abc" }),
      signal: expect.any(AbortSignal),
    });
  });

  it("returns data from successful response", async () => {
    vi.stubEnv("INTERNAL_API_SECRET", "test-secret");

    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve({ success: true, data: { id: 42 } }),
    });

    const { forwardToServer } = await loadModule();
    const result = await forwardToServer<{ id: number }>("/test", {});

    expect(result).toEqual({ id: 42 });
  });

  it("throws on non-ok response with error field", async () => {
    vi.stubEnv("INTERNAL_API_SECRET", "test-secret");

    fetchMock.mockResolvedValueOnce({
      ok: false,
      json: () => Promise.resolve({ error: "Song already exists" }),
    });

    const { forwardToServer } = await loadModule();
    await expect(forwardToServer("/test", {})).rejects.toThrow("Song already exists");
  });

  it("throws on non-ok response with message field", async () => {
    vi.stubEnv("INTERNAL_API_SECRET", "test-secret");

    fetchMock.mockResolvedValueOnce({
      ok: false,
      json: () => Promise.resolve({ message: "Rate limited" }),
    });

    const { forwardToServer } = await loadModule();
    await expect(forwardToServer("/test", {})).rejects.toThrow("Rate limited");
  });

  it("throws generic error when no error/message in response", async () => {
    vi.stubEnv("INTERNAL_API_SECRET", "test-secret");

    fetchMock.mockResolvedValueOnce({
      ok: false,
      json: () => Promise.resolve({}),
    });

    const { forwardToServer } = await loadModule();
    await expect(forwardToServer("/test", {})).rejects.toThrow("Internal API error");
  });

  it("throws when INTERNAL_API_SECRET is not set", async () => {
    vi.stubEnv("INTERNAL_API_SECRET", "");

    // Simulate missing env by removing the variable
    delete process.env.INTERNAL_API_SECRET;

    const { forwardToServer } = await loadModule();
    await expect(forwardToServer("/test", {})).rejects.toThrow(
      "INTERNAL_API_SECRET environment variable is required",
    );
  });

  it("throws when fetch rejects with network error", async () => {
    vi.stubEnv("INTERNAL_API_SECRET", "test-secret");
    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));
    const { forwardToServer } = await loadModule();
    await expect(forwardToServer("/test", {})).rejects.toThrow("fetch failed");
  });

  it("throws when error response has invalid JSON", async () => {
    vi.stubEnv("INTERNAL_API_SECRET", "test-secret");
    fetchMock.mockResolvedValueOnce({
      ok: false,
      json: () => Promise.reject(new SyntaxError("Unexpected token")),
    });
    const { forwardToServer } = await loadModule();
    await expect(forwardToServer("/test", {})).rejects.toThrow();
  });

  it("handles multiple concurrent requests independently", async () => {
    vi.stubEnv("INTERNAL_API_SECRET", "test-secret");

    fetchMock
      .mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({ success: true, data: { id: 1 } }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({ success: true, data: { id: 2 } }),
      });

    const { forwardToServer } = await loadModule();
    const [r1, r2] = await Promise.all([
      forwardToServer<{ id: number }>("/path1", { a: 1 }),
      forwardToServer<{ id: number }>("/path2", { b: 2 }),
    ]);

    expect(r1).toEqual({ id: 1 });
    expect(r2).toEqual({ id: 2 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("handles large request payloads", async () => {
    vi.stubEnv("INTERNAL_API_SECRET", "test-secret");

    const largePayload = {
      items: Array.from({ length: 1000 }, (_, i) => ({ id: i, name: `item-${i}` })),
    };

    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve({ success: true, data: { count: 1000 } }),
    });

    const { forwardToServer } = await loadModule();
    const result = await forwardToServer<{ count: number }>("/bulk", largePayload);

    expect(result).toEqual({ count: 1000 });
    // Verify the large payload was serialized correctly
    const callBody = fetchMock.mock.calls[0][1].body;
    expect(JSON.parse(callBody)).toEqual(largePayload);
  });
});
