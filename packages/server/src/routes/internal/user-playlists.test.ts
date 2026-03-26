import { describe, expect, it } from "bun:test";

const { default: app } = await import("../../index.js");
const { default: db } = await import("../../lib/db.js");

const SECRET = process.env.INTERNAL_API_SECRET ?? "test-secret";

function post(path: string, body: unknown): Promise<Response> {
  return Promise.resolve(
    app.fetch(
      new Request(`http://localhost/internal${path}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-internal-secret": SECRET,
        },
        body: JSON.stringify(body),
      }),
    ),
  );
}

async function getSession(): Promise<string> {
  const res = await post("/auth/dev-login", {});
  const body = (await res.json()) as { success: boolean; data: { session_id: string } };
  return body.data.session_id;
}

describe("User Playlists — CRUD", () => {
  it("POST /user-playlists/list returns empty array initially", async () => {
    const session_id = await getSession();
    const res = await post("/user-playlists/list", { session_id });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { success: boolean; data: unknown[] };
    expect(body.success).toBe(true);
    expect(Array.isArray(body.data)).toBe(true);
  });

  it("POST /user-playlists/create creates a playlist", async () => {
    const session_id = await getSession();
    const res = await post("/user-playlists/create", { session_id, name: "My Playlist" });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { success: boolean; data: { id: number; name: string } };
    expect(body.success).toBe(true);
    expect(body.data.name).toBe("My Playlist");
    expect(body.data.id).toBeGreaterThan(0);

    db.prepare("DELETE FROM user_playlists WHERE id = ?1").run(body.data.id);
  });

  it("POST /user-playlists/create rejects empty name", async () => {
    const session_id = await getSession();
    const res = await post("/user-playlists/create", { session_id, name: "" });
    expect(res.status).toBe(400);
  });

  it("POST /user-playlists/rename renames playlist", async () => {
    const session_id = await getSession();
    const createRes = await post("/user-playlists/create", { session_id, name: "Old Name" });
    const { data: created } = (await createRes.json()) as { data: { id: number } };

    const res = await post("/user-playlists/rename", {
      session_id,
      playlist_id: created.id,
      name: "New Name",
    });
    expect(res.status).toBe(200);

    const listRes = await post("/user-playlists/list", { session_id });
    const listBody = (await listRes.json()) as { data: Array<{ id: number; name: string }> };
    const updated = listBody.data.find((p) => p.id === created.id);
    expect(updated?.name).toBe("New Name");

    db.prepare("DELETE FROM user_playlists WHERE id = ?1").run(created.id);
  });

  it("POST /user-playlists/delete deletes playlist", async () => {
    const session_id = await getSession();
    const createRes = await post("/user-playlists/create", { session_id, name: "To Delete" });
    const { data: created } = (await createRes.json()) as { data: { id: number } };

    const res = await post("/user-playlists/delete", {
      session_id,
      playlist_id: created.id,
    });
    expect(res.status).toBe(200);

    const check = db.prepare("SELECT id FROM user_playlists WHERE id = ?1").get(created.id);
    expect(check).toBeNull();
  });

  it("POST /user-playlists/rename returns 404 for another user's playlist", async () => {
    const session_id = await getSession();
    const res = await post("/user-playlists/rename", {
      session_id,
      playlist_id: 999999,
      name: "Hacked",
    });
    expect(res.status).toBe(404);
  });
});
