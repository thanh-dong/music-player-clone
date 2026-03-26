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

describe("POST /internal/songs/unflag", () => {
  it("returns 400 when song_id is missing", async () => {
    const res = await post("/songs/unflag", {});
    expect(res.status).toBe(400);
  });
});
