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

describe("POST /internal/admin/flagged/detail", () => {
  it("returns 400 when session_id is missing", async () => {
    const res = await post("/admin/flagged/detail", { song_id: 1 });
    expect(res.status).toBe(400);
  });

  it("returns 400 when song_id is missing", async () => {
    const res = await post("/admin/flagged/detail", {});
    expect(res.status).toBe(400);
  });

  it("returns 400 when song_id is not a positive integer", async () => {
    const res = await post("/admin/flagged/detail", {
      song_id: -1,
    });
    expect(res.status).toBe(400);
  });
});
