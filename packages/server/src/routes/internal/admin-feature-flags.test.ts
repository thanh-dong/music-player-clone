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

async function getAdminSession(): Promise<string> {
  const res = await post("/auth/dev-login", {});
  const body = (await res.json()) as { success: boolean; data: { session_id: string } };
  return body.data.session_id;
}

describe("Admin Feature Flags routes", () => {
  it("POST /internal/admin/feature-flags/list returns all flags", async () => {
    const session_id = await getAdminSession();
    const res = await post("/admin/feature-flags/list", { session_id });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: boolean;
      data: Array<{ key: string; enabled: boolean; label: string; description: string }>;
    };
    expect(body.success).toBe(true);
    expect(Array.isArray(body.data)).toBe(true);
    const luckySkip = body.data.find((f) => f.key === "lucky_skip");
    expect(luckySkip).toBeDefined();
    expect(typeof luckySkip?.enabled).toBe("boolean");
    expect(luckySkip?.label).toBe("Lucky Skip");
  });

  it("POST /internal/admin/feature-flags/toggle toggles a flag", async () => {
    const session_id = await getAdminSession();

    // Disable lucky_skip
    const disableRes = await post("/admin/feature-flags/toggle", {
      session_id,
      key: "lucky_skip",
      enabled: false,
    });
    expect(disableRes.status).toBe(200);
    const disableBody = (await disableRes.json()) as {
      success: boolean;
      data: { key: string; enabled: boolean };
    };
    expect(disableBody.success).toBe(true);
    expect(disableBody.data.enabled).toBe(false);

    // Re-enable lucky_skip
    const enableRes = await post("/admin/feature-flags/toggle", {
      session_id,
      key: "lucky_skip",
      enabled: true,
    });
    const enableBody = (await enableRes.json()) as {
      success: boolean;
      data: { key: string; enabled: boolean };
    };
    expect(enableBody.data.enabled).toBe(true);
  });

  it("POST /internal/admin/feature-flags/toggle returns 404 for unknown key", async () => {
    const session_id = await getAdminSession();
    const res = await post("/admin/feature-flags/toggle", {
      session_id,
      key: "nonexistent_flag",
      enabled: false,
    });
    expect(res.status).toBe(404);
  });

  it("POST /internal/admin/feature-flags/list returns 401 without auth", async () => {
    const res = await post("/admin/feature-flags/list", { session_id: "invalid" });
    expect(res.status).toBe(401);
  });
});
