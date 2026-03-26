import { describe, expect, test } from "bun:test";

import { getAppState, setAppState } from "../../lib/slack-notify.js";

const { default: app } = await import("../../index.js");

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

describe("admin-karaoke routes", () => {
  test("POST /karaoke/enable returns 200 even when no song is playing (standby mode)", async () => {
    const session_id = await getSession();
    const res = await post("/admin/karaoke/enable", { session_id });
    expect(res.status).toBe(200);
    const json = (await res.json()) as { success: boolean };
    expect(json.success).toBe(true);
    // Clean up: disable karaoke after enabling in standby
    await post("/admin/karaoke/disable", { session_id });
  });

  test("POST /karaoke/enable clears stale now_playing_id in standby mode", async () => {
    const session_id = await getSession();
    setAppState("now_playing_id", "99999");

    const res = await post("/admin/karaoke/enable", { session_id });

    expect(res.status).toBe(200);
    expect(getAppState("now_playing_id")).toBe("");

    await post("/admin/karaoke/disable", { session_id });
  });

  test("POST /karaoke/disable returns 200", async () => {
    const session_id = await getSession();
    const res = await post("/admin/karaoke/disable", { session_id });
    expect(res.status).toBe(200);
    const json = (await res.json()) as { success: boolean };
    expect(json.success).toBe(true);
  });

  test("POST /karaoke/enable returns 400 without session_id", async () => {
    const res = await post("/admin/karaoke/enable", {});
    expect(res.status).toBe(400);
  });

  test("POST /karaoke/disable returns 400 without session_id", async () => {
    const res = await post("/admin/karaoke/disable", {});
    expect(res.status).toBe(400);
  });
});
