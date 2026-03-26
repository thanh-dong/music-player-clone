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

describe("Profile alias routes", () => {
  it("POST /internal/profile/alias updates alias", async () => {
    const session_id = await getSession();

    const res = await post("/profile/alias", {
      session_id,
      alias_name: "  Captain L  ",
      avatar_style: null,
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: boolean;
      data: { alias_name: string | null; display_name: string };
    };

    expect(body.success).toBe(true);
    expect(body.data.alias_name).toBe("Captain L");
    expect(body.data.display_name).toBe("Captain L");
  });

  it("POST /internal/profile/alias clears alias when empty", async () => {
    const session_id = await getSession();

    await post("/profile/alias", {
      session_id,
      alias_name: "Alias To Clear",
      avatar_style: null,
    });
    const res = await post("/profile/alias", {
      session_id,
      alias_name: "   ",
      avatar_style: null,
    });
    expect(res.status).toBe(200);

    const body = (await res.json()) as {
      success: boolean;
      data: { alias_name: string | null; display_name: string };
    };

    expect(body.success).toBe(true);
    expect(body.data.alias_name).toBeNull();
    expect(body.data.display_name.length).toBeGreaterThan(0);
  });

  it("POST /internal/profile/alias rejects too short alias", async () => {
    const session_id = await getSession();

    const res = await post("/profile/alias", {
      session_id,
      alias_name: "a",
      avatar_style: null,
    });
    expect(res.status).toBe(400);
  });

  it("POST /internal/profile/alias requires auth", async () => {
    const res = await post("/profile/alias", {
      alias_name: "No Session",
      avatar_style: null,
    });
    expect(res.status).toBe(400);
  });

  it("auth/me returns alias-first display name", async () => {
    const session_id = await getSession();

    await post("/profile/alias", {
      session_id,
      alias_name: "Alias Me",
      avatar_style: null,
    });
    const res = await post("/auth/me", { session_id });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { success: boolean; data: { display_name: string } };

    expect(body.success).toBe(true);
    expect(body.data.display_name).toBe("Alias Me");

    // cleanup alias for dev user in test DB
    db.prepare("UPDATE users SET alias_name = NULL WHERE slack_id = ?1").run("DEV001");
  });

  it("saves avatar_style = fun-emoji", async () => {
    const session_id = await getSession();
    const res = await post("/profile/alias", {
      session_id,
      alias_name: "Sleepy Raccoon 42",
      avatar_style: "fun-emoji",
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: boolean;
      data: { avatar_style: string | null };
    };
    expect(body.data.avatar_style).toBe("fun-emoji");
  });

  it("saves avatar_style = null (Slack avatar)", async () => {
    const session_id = await getSession();
    const res = await post("/profile/alias", {
      session_id,
      alias_name: "Sleepy Raccoon 42",
      avatar_style: null,
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: boolean;
      data: { avatar_style: string | null };
    };
    expect(body.data.avatar_style).toBeNull();
  });

  it("rejects missing avatar_style", async () => {
    const session_id = await getSession();
    const res = await post("/profile/alias", {
      session_id,
      alias_name: "Test Name",
    });
    expect(res.status).toBe(400);
  });
});
