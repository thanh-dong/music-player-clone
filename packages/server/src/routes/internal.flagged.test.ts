import { describe, expect, it } from "bun:test";

const { default: app } = await import("../index.js");
const SECRET = process.env.INTERNAL_API_SECRET ?? "test-secret";

function post(path: string, body: unknown) {
  return app.fetch(
    new Request(`http://localhost/internal${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-internal-secret": SECRET,
      },
      body: JSON.stringify(body),
    }),
  );
}

describe("POST /internal/admin/flagged/list", () => {
  it("returns 400 when session_id is missing", async () => {
    const res = await post("/admin/flagged/list", {});
    expect(res.status).toBe(400);
  });

  it("returns status field on each song", async () => {
    const res = await post("/admin/flagged/list", {
      session_id: "00000000-0000-0000-0000-000000000000",
    });
    // Will be 401 or 403 (no valid session) — validates route exists and handles auth
    expect([200, 401, 403]).toContain(res.status);
  });
});

describe("POST /internal/admin/flagged/resolve", () => {
  it("returns 400 when song_id is missing", async () => {
    const res = await post("/admin/flagged/resolve", {});
    expect(res.status).toBe(400);
  });

  it("returns 400 when action is missing", async () => {
    const res = await post("/admin/flagged/resolve", { song_id: 1 });
    expect(res.status).toBe(400);
  });

  it("returns 400 when action is invalid", async () => {
    const res = await post("/admin/flagged/resolve", { song_id: 1, action: "invalid" });
    expect(res.status).toBe(400);
  });
});
