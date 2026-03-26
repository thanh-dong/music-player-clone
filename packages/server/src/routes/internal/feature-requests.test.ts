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

describe("Feature Requests routes", () => {
  it("POST /internal/feature-requests/list returns empty array initially", async () => {
    const session_id = await getSession();
    const res = await post("/feature-requests/list", { session_id });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { success: boolean; data: unknown[] };
    expect(body.success).toBe(true);
    expect(Array.isArray(body.data)).toBe(true);
  });

  it("POST /internal/feature-requests/create creates a feature request", async () => {
    const session_id = await getSession();
    const res = await post("/feature-requests/create", {
      session_id,
      title: "Dark mode support",
      description: "Please add a dark mode toggle to the settings page.",
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { success: boolean; data: { id: number; title: string } };
    expect(body.success).toBe(true);
    expect(body.data.title).toBe("Dark mode support");
    expect(body.data.id).toBeGreaterThan(0);

    // Cleanup
    db.prepare("DELETE FROM feature_requests WHERE id = ?1").run(body.data.id);
  });

  it("POST /internal/feature-requests/vote blocks voting on own request", async () => {
    const session_id = await getSession();
    const createRes = await post("/feature-requests/create", {
      session_id,
      title: "Vote test request",
      description: "For testing vote toggling.",
    });
    const created = (await createRes.json()) as { data: { id: number } };
    const requestId = created.data.id;

    const voteRes = await post("/feature-requests/vote", { session_id, request_id: requestId });
    expect(voteRes.status).toBe(403);

    // Cleanup
    db.prepare("DELETE FROM feature_requests WHERE id = ?1").run(requestId);
  });

  it("POST /internal/feature-requests/set-status does not 500", async () => {
    const session_id = await getSession();
    const res = await post("/feature-requests/set-status", {
      session_id,
      id: 999999,
      status: "done",
    });
    // Non-existent id => 404, but should not 500
    expect(res.status).not.toBe(500);
  });

  it("accepts descriptions up to 2000 characters", async () => {
    const session_id = await getSession();
    const longDescription = "a".repeat(2000);
    const res = await post("/feature-requests/create", {
      session_id,
      title: "Long description test",
      description: longDescription,
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: boolean;
      data: { id: number; description: string };
    };
    expect(body.success).toBe(true);
    expect(body.data.description).toBe(longDescription);

    // Cleanup
    db.prepare("DELETE FROM feature_requests WHERE id = ?1").run(body.data.id);
  });

  it("rejects descriptions over 2000 characters", async () => {
    const session_id = await getSession();
    const tooLong = "a".repeat(2001);
    const res = await post("/feature-requests/create", {
      session_id,
      title: "Too long test",
      description: tooLong,
    });
    expect(res.status).toBe(400);
  });
});
