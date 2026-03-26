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

describe("POST /internal/admin/blacklist/songs/list", () => {
  it("returns 400 when session_id is missing", async () => {
    const res = await post("/admin/blacklist/songs/list", {});
    expect(res.status).toBe(400);
  });
});

describe("POST /internal/admin/blacklist/songs/add", () => {
  it("returns 400 when youtube_id is missing", async () => {
    const res = await post("/admin/blacklist/songs/add", {});
    expect(res.status).toBe(400);
  });

  it("returns 400 when title is missing", async () => {
    const res = await post("/admin/blacklist/songs/add", { youtube_id: "abc123" });
    expect(res.status).toBe(400);
  });
});

describe("POST /internal/admin/blacklist/songs/remove", () => {
  it("returns 400 when youtube_id is missing", async () => {
    const res = await post("/admin/blacklist/songs/remove", {});
    expect(res.status).toBe(400);
  });
});

describe("POST /internal/admin/blacklist/genres/list", () => {
  it("returns 400 when session_id is missing", async () => {
    const res = await post("/admin/blacklist/genres/list", {});
    expect(res.status).toBe(400);
  });
});

describe("POST /internal/admin/blacklist/genres/set", () => {
  it("returns 400 when genre is missing", async () => {
    const res = await post("/admin/blacklist/genres/set", {});
    expect(res.status).toBe(400);
  });

  it("returns 400 when blocked is missing", async () => {
    const res = await post("/admin/blacklist/genres/set", { genre: "Rock" });
    expect(res.status).toBe(400);
  });
});

describe("POST /internal/songs/add — blacklist enforcement (route existence check)", () => {
  it("returns 400 when required fields are missing (confirms route is registered)", async () => {
    const res = await post("/songs/add", {});
    expect(res.status).toBe(400);
  });
});
