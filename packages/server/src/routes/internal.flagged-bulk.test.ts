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

describe("POST /internal/admin/flagged/bulk-resolve", () => {
  it("returns 400 when session_id is missing", async () => {
    const res = await post("/admin/flagged/bulk-resolve", {
      song_ids: [1, 2],
      action: "remove",
    });
    expect(res.status).toBe(400);
  });

  it("returns 400 when song_ids is missing", async () => {
    const res = await post("/admin/flagged/bulk-resolve", {
      action: "remove",
    });
    expect(res.status).toBe(400);
  });

  it("returns 400 when song_ids is empty", async () => {
    const res = await post("/admin/flagged/bulk-resolve", {
      song_ids: [],
      action: "remove",
    });
    expect(res.status).toBe(400);
  });

  it("returns 400 when action is invalid", async () => {
    const res = await post("/admin/flagged/bulk-resolve", {
      song_ids: [1],
      action: "delete",
    });
    expect(res.status).toBe(400);
  });
});
