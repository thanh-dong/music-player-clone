import { beforeEach, describe, expect, it, mock } from "bun:test";

// Mock binary-manager before importing the route
mock.module("../../lib/binary-manager.js", () => ({
  getBinaryInfo: mock(async (binary: string) => ({
    name: binary,
    version: binary === "yt-dlp" ? "2024.12.23" : "N-118134-20250109",
    path: `/usr/local/bin/${binary}`,
  })),
  checkUpdate: mock(async (binary: string) => ({
    name: binary,
    current: binary === "yt-dlp" ? "2024.12.23" : "N-118134-20250109",
    latest: binary === "yt-dlp" ? "2025.01.15" : "N-119000-20250115",
    updateAvailable: true,
  })),
  updateBinary: mock(async (_binary: string, onProgress: (p: unknown) => void) => {
    onProgress({ binary: _binary, step: "done", newVersion: "2025.01.15" });
  }),
  getBinaryState: mock(() => ({
    lastCheck: null,
    lastCheckResult: null,
    updating: false,
    lastUpdateStep: null,
    lastUpdateError: null,
  })),
  isAnyUpdateRunning: mock(() => null),
}));

// Mock stream-session
mock.module("../../lib/stream-session.js", () => ({
  stopAudio: mock(() => {}),
}));

// Mock broadcast
mock.module("../../lib/broadcast.js", () => ({
  broadcastAudioFinished: mock(() => {}),
  broadcastNowPlayingChanged: mock(() => {}),
  broadcastBinaryUpdateProgress: mock(() => {}),
}));

// Mock app-state (slack-notify)
mock.module("../../lib/slack-notify.js", () => ({
  setAppState: mock(() => {}),
}));

import { Hono } from "hono";
import type { AdminEnv } from "../../lib/middleware.js";
import { adminBinariesRoutes } from "./admin-binaries.js";

// Create a test app that skips auth middleware
function createTestApp(): Hono<AdminEnv> {
  const app = new Hono<AdminEnv>();
  // Set fake admin user in context
  app.use("*", async (c, next) => {
    c.set("user", {
      slack_id: "U_ADMIN",
      display_name: "Admin",
      avatar_url: null,
      email: null,
      is_admin: true,
      avatar_style: null,
      avatar_seed: null,
    });
    c.set("body", await c.req.json().catch(() => ({})));
    await next();
  });
  app.route("/admin/binaries", adminBinariesRoutes);
  return app;
}

describe("admin-binaries routes", () => {
  let app: Hono<AdminEnv>;

  beforeEach(() => {
    app = createTestApp();
  });

  describe("POST /admin/binaries/status", () => {
    it("returns versions for both binaries", async () => {
      const res = await app.request("/admin/binaries/status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ session_id: "test" }),
      });
      expect(res.status).toBe(200);
      const body = (await res.json()) as {
        success: boolean;
        data: { ytDlp: { name: string; version: string }; ffmpeg: { name: string } };
      };
      expect(body.success).toBe(true);
      expect(body.data.ytDlp.name).toBe("yt-dlp");
      expect(body.data.ytDlp.version).toBe("2024.12.23");
      expect(body.data.ffmpeg.name).toBe("ffmpeg");
    });
  });

  describe("POST /admin/binaries/check-updates", () => {
    it("returns update availability for both binaries", async () => {
      const res = await app.request("/admin/binaries/check-updates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ session_id: "test" }),
      });
      expect(res.status).toBe(200);
      const body = (await res.json()) as {
        success: boolean;
        data: { ytDlp: { updateAvailable: boolean }; ffmpeg: { updateAvailable: boolean } };
      };
      expect(body.success).toBe(true);
      expect(body.data.ytDlp.updateAvailable).toBe(true);
      expect(body.data.ffmpeg.updateAvailable).toBe(true);
    });
  });

  describe("POST /admin/binaries/update", () => {
    it("starts update and returns immediately", async () => {
      const res = await app.request("/admin/binaries/update", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ session_id: "test", binary: "yt-dlp" }),
      });
      expect(res.status).toBe(200);
      const body = (await res.json()) as {
        success: boolean;
        data: { started: boolean; binary: string };
      };
      expect(body.success).toBe(true);
      expect(body.data.started).toBe(true);
      expect(body.data.binary).toBe("yt-dlp");
    });

    it("rejects invalid binary name", async () => {
      const res = await app.request("/admin/binaries/update", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ session_id: "test", binary: "invalid" }),
      });
      expect(res.status).toBe(400);
    });
  });
});
