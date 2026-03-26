import { beforeEach, describe, expect, it, mock } from "bun:test";

// Control variables for per-test mock behavior
let mockTokenSuccess = true;
let mockIdentitySuccess = true;

// Mock fetch before importing the app
const mockFetch = mock(async (url: string | URL | Request, _opts?: RequestInit) => {
  const urlStr = url.toString();
  if (urlStr.includes("oauth.v2.access")) {
    if (!mockTokenSuccess) {
      return new Response(JSON.stringify({ ok: false, error: "invalid_code" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    return new Response(
      JSON.stringify({
        ok: true,
        authed_user: { id: "U123", access_token: "xoxp-test" },
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  }
  if (urlStr.includes("users.identity")) {
    if (!mockIdentitySuccess) {
      return new Response(JSON.stringify({ ok: false, error: "not_authed" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    return new Response(
      JSON.stringify({
        ok: true,
        user: {
          id: "U123",
          name: "Test User",
          email: "test@example.com",
          image_192: "https://example.com/avatar.jpg",
        },
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  }
  return new Response(JSON.stringify({ ok: false }), { status: 500 });
});

global.fetch = mockFetch as unknown as typeof fetch;

const { default: app } = await import("../index.js");
const SECRET = process.env.INTERNAL_API_SECRET ?? "test-secret";

describe("POST /internal/auth/exchange", () => {
  beforeEach(() => {
    mockFetch.mockClear();
    mockTokenSuccess = true;
    mockIdentitySuccess = true;
  });

  it("exchanges code, upserts user, returns session_id", async () => {
    const res = await app.fetch(
      new Request("http://localhost/internal/auth/exchange", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-internal-secret": SECRET,
        },
        body: JSON.stringify({ code: "valid-code" }),
      }),
    );

    expect(res.status).toBe(200);
    const body = (await res.json()) as { success: boolean; data: { session_id: string } };
    expect(body.success).toBe(true);
    expect(body.data.session_id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });

  it("returns 400 when code is missing", async () => {
    const res = await app.fetch(
      new Request("http://localhost/internal/auth/exchange", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-internal-secret": SECRET,
        },
        body: JSON.stringify({}),
      }),
    );

    expect(res.status).toBe(400);
    const body = (await res.json()) as { success: boolean };
    expect(body.success).toBe(false);
  });

  it("returns 403 when secret is missing", async () => {
    const res = await app.fetch(
      new Request("http://localhost/internal/auth/exchange", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: "valid-code" }),
      }),
    );

    expect(res.status).toBe(403);
  });

  it("returns 400 when Slack token exchange fails", async () => {
    mockTokenSuccess = false;
    const res = await app.fetch(
      new Request("http://localhost/internal/auth/exchange", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-internal-secret": SECRET,
        },
        body: JSON.stringify({ code: "bad-code" }),
      }),
    );
    expect(res.status).toBe(400);
    const body = (await res.json()) as { success: boolean; error: string };
    expect(body.success).toBe(false);
    expect(body.error).toMatch(/Slack OAuth error/);
  });

  it("returns 400 when Slack identity fetch fails", async () => {
    mockIdentitySuccess = false;
    const res = await app.fetch(
      new Request("http://localhost/internal/auth/exchange", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-internal-secret": SECRET,
        },
        body: JSON.stringify({ code: "valid-code" }),
      }),
    );
    expect(res.status).toBe(400);
    const body = (await res.json()) as { success: boolean; error: string };
    expect(body.success).toBe(false);
    expect(body.error).toMatch(/Slack identity error/);
  });
});
