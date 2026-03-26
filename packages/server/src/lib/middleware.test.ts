import { describe, expect, it } from "bun:test";

const { default: app } = await import("../index.js");
const { default: db } = await import("./db.js");
const SECRET = process.env.INTERNAL_API_SECRET ?? "test-secret";

function seedUser(slackId: string, isAdmin = false): void {
  db.prepare(
    "INSERT OR IGNORE INTO users (slack_id, display_name, is_admin) VALUES (?1, ?2, ?3)",
  ).run(slackId, "Test User", isAdmin ? 1 : 0);
}

function createSession(userId: string, expiresAt?: string): string {
  const sessionId = crypto.randomUUID();
  const expires = expiresAt ?? new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString();
  db.prepare("INSERT INTO sessions (id, user_id, expires_at) VALUES (?1, ?2, ?3)").run(
    sessionId,
    userId,
    expires,
  );
  return sessionId;
}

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

describe("authMiddleware", () => {
  it("rejects missing session_id with 400", async () => {
    const res = await post("/playlist/today", {});
    expect(res.status).toBe(400);
    const body = (await res.json()) as { success: boolean; error: string };
    expect(body.success).toBe(false);
    expect(body.error).toContain("session_id");
  });

  it("rejects expired session with 401", async () => {
    const userId = `MW-EXP-${crypto.randomUUID()}`;
    seedUser(userId);
    const expiredAt = new Date(Date.now() - 60 * 1000).toISOString();
    const sessionId = createSession(userId, expiredAt);

    const res = await post("/playlist/today", { session_id: sessionId });
    expect(res.status).toBe(401);
    const body = (await res.json()) as { success: boolean; error: string };
    expect(body.success).toBe(false);
    expect(body.error).toContain("Unauthorized");
  });

  it("rejects nonexistent session with 401", async () => {
    const fakeSessionId = crypto.randomUUID();
    const res = await post("/playlist/today", { session_id: fakeSessionId });
    expect(res.status).toBe(401);
    const body = (await res.json()) as { success: boolean; error: string };
    expect(body.success).toBe(false);
    expect(body.error).toContain("Unauthorized");
  });

  it("accepts valid session with 200", async () => {
    const userId = `MW-OK-${crypto.randomUUID()}`;
    seedUser(userId);
    const sessionId = createSession(userId);

    const res = await post("/playlist/today", { session_id: sessionId });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { success: boolean };
    expect(body.success).toBe(true);
  });
});

describe("adminMiddleware", () => {
  it("rejects non-admin user with 403", async () => {
    const userId = `MW-NOADM-${crypto.randomUUID()}`;
    seedUser(userId, false);
    const sessionId = createSession(userId);

    const res = await post("/admin/users/list", { session_id: sessionId });
    expect(res.status).toBe(403);
    const body = (await res.json()) as { success: boolean; error: string };
    expect(body.success).toBe(false);
    expect(body.error).toContain("Forbidden");
  });

  it("accepts admin user (not 403)", async () => {
    const userId = `MW-ADM-${crypto.randomUUID()}`;
    seedUser(userId, true);
    const sessionId = createSession(userId);

    const res = await post("/admin/users/list", { session_id: sessionId });
    expect(res.status).not.toBe(403);
    const body = (await res.json()) as { success: boolean };
    expect(body.success).toBe(true);
  });
});
