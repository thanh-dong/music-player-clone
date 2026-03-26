import { describe, expect, it } from "bun:test";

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

// ── Status ──────────────────────────────────────────────────────────────

describe("POST /internal/admin/voice-bot/status", () => {
  it("returns success with voice bot status", async () => {
    const session_id = await getSession();
    const res = await post("/admin/voice-bot/status", { session_id });
    expect(res.status).toBe(200);

    const body = (await res.json()) as {
      success: boolean;
      data: {
        enabled: boolean;
        volume: number;
        templates: Array<{ id: string; template: string }>;
        stats: {
          announcementsToday: number;
          lastPlayedAt: string | null;
          lastAnnouncementText: string | null;
        };
      };
    };

    expect(body.success).toBe(true);
    expect(typeof body.data.enabled).toBe("boolean");
    expect(typeof body.data.volume).toBe("number");
    expect(Array.isArray(body.data.templates)).toBe(true);
    expect(typeof body.data.stats.announcementsToday).toBe("number");
  });

  it("returns 400 without session_id", async () => {
    const res = await post("/admin/voice-bot/status", {});
    expect(res.status).toBe(400);
  });
});

// ── Toggle ──────────────────────────────────────────────────────────────

describe("POST /internal/admin/voice-bot/toggle", () => {
  it("toggles voice bot enabled state", async () => {
    const session_id = await getSession();
    const res = await post("/admin/voice-bot/toggle", { session_id, enabled: true });
    expect(res.status).toBe(200);

    const body = (await res.json()) as { success: boolean; data: { enabled: boolean } };
    expect(body.success).toBe(true);
    expect(body.data.enabled).toBe(true);
  });

  it("returns 401 with invalid session_id", async () => {
    const res = await post("/admin/voice-bot/toggle", { session_id: "not-a-uuid", enabled: true });
    expect(res.status).toBe(401);
  });

  it("persists state across requests", async () => {
    const session_id = await getSession();

    // Toggle on
    await post("/admin/voice-bot/toggle", { session_id, enabled: true });

    // Check status reflects enabled
    const statusRes = await post("/admin/voice-bot/status", { session_id });
    const statusBody = (await statusRes.json()) as {
      success: boolean;
      data: { enabled: boolean };
    };
    expect(statusBody.data.enabled).toBe(true);

    // Toggle off
    await post("/admin/voice-bot/toggle", { session_id, enabled: false });

    // Verify disabled
    const statusRes2 = await post("/admin/voice-bot/status", { session_id });
    const statusBody2 = (await statusRes2.json()) as {
      success: boolean;
      data: { enabled: boolean };
    };
    expect(statusBody2.data.enabled).toBe(false);
  });
});

// ── Volume ──────────────────────────────────────────────────────────────

describe("POST /internal/admin/voice-bot/volume", () => {
  it("sets volume successfully", async () => {
    const session_id = await getSession();
    const res = await post("/admin/voice-bot/volume", { session_id, volume: 0.8 });
    expect(res.status).toBe(200);

    const body = (await res.json()) as { success: boolean; data: { volume: number } };
    expect(body.success).toBe(true);
    expect(body.data.volume).toBe(0.8);
  });

  it("returns 400 for volume > 1.5 (VOICE_BOT_MAX_VOLUME)", async () => {
    const session_id = await getSession();
    const res = await post("/admin/voice-bot/volume", { session_id, volume: 2.0 });
    expect(res.status).toBe(400);
  });

  it("returns 400 for volume < 0", async () => {
    const session_id = await getSession();
    const res = await post("/admin/voice-bot/volume", { session_id, volume: -0.5 });
    expect(res.status).toBe(400);
  });

  it("returns 400 without session_id", async () => {
    const res = await post("/admin/voice-bot/volume", { volume: 0.5 });
    expect(res.status).toBe(400);
  });
});

// ── Templates Add ───────────────────────────────────────────────────────

describe("POST /internal/admin/voice-bot/templates/add", () => {
  it("adds a custom template with valid placeholders", async () => {
    const session_id = await getSession();
    const template = "Now playing {{song}} requested by {{user}}!";
    const res = await post("/admin/voice-bot/templates/add", { session_id, template });
    expect(res.status).toBe(200);

    const body = (await res.json()) as {
      success: boolean;
      data: { id: string; template: string };
    };
    expect(body.success).toBe(true);
    expect(body.data.id).toMatch(/^custom-/);
    expect(body.data.template).toBe(template);

    // Cleanup: delete the template we just added
    await post("/admin/voice-bot/templates/delete", { session_id, id: body.data.id });
  });

  it("returns 400 when template missing {{song}} placeholder", async () => {
    const session_id = await getSession();
    const res = await post("/admin/voice-bot/templates/add", {
      session_id,
      template: "Playing a song for {{user}} right now!",
    });
    expect(res.status).toBe(400);
  });

  it("returns 400 when template missing {{user}} placeholder", async () => {
    const session_id = await getSession();
    const res = await post("/admin/voice-bot/templates/add", {
      session_id,
      template: "Now playing {{song}} on the speakers!",
    });
    expect(res.status).toBe(400);
  });

  it("returns 400 when template is too short", async () => {
    const session_id = await getSession();
    const res = await post("/admin/voice-bot/templates/add", {
      session_id,
      template: "Hi",
    });
    expect(res.status).toBe(400);
  });
});

// ── Templates Delete ────────────────────────────────────────────────────

describe("POST /internal/admin/voice-bot/templates/delete", () => {
  it("deletes a custom template", async () => {
    const session_id = await getSession();

    // First add a template
    const addRes = await post("/admin/voice-bot/templates/add", {
      session_id,
      template: "Here comes {{song}} by request of {{user}}!",
    });
    const addBody = (await addRes.json()) as {
      success: boolean;
      data: { id: string; template: string };
    };
    const templateId = addBody.data.id;

    // Delete it
    const res = await post("/admin/voice-bot/templates/delete", {
      session_id,
      id: templateId,
    });
    expect(res.status).toBe(200);

    const body = (await res.json()) as { success: boolean; data: { deleted: string } };
    expect(body.success).toBe(true);
    expect(body.data.deleted).toBe(templateId);
  });

  it("returns 404 when template not found", async () => {
    const session_id = await getSession();
    const res = await post("/admin/voice-bot/templates/delete", {
      session_id,
      id: "custom-nonexistent-99999",
    });
    expect(res.status).toBe(404);
  });

  it("returns 400 when trying to delete non-custom template", async () => {
    const session_id = await getSession();
    const res = await post("/admin/voice-bot/templates/delete", {
      session_id,
      id: "default-1",
    });
    expect(res.status).toBe(400);
  });
});
