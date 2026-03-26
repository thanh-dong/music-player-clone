# Admin Binary Updates (yt-dlp & FFmpeg) Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** Allow admins to check yt-dlp and FFmpeg versions in the settings page, compare against GitHub releases, and update binaries in-place with playback auto-stop.

**Architecture:** New `admin-binaries` Hono sub-app with 3 POST routes (status, check-updates, update), mounted under `/admin/binaries/*` with existing admin middleware. A `binary-manager.ts` utility handles version detection, GitHub API checks, and binary download/replacement. Web side adds server functions and a "System Binaries" UI section to the existing settings page.

**Tech Stack:** Hono routes (Bun), `Bun.spawn()` for version detection, `fetch` for GitHub API, `Bun.write()` + `fs.rename()` for atomic replacement, TanStack Query + mutations on web side, Tailwind v4 for UI.

---

## Task 1: Add Shared Types

**Files:**
- Modify: `packages/shared/src/types.ts`

**Step 1: Add binary types to shared package**

Add these types at the end of `packages/shared/src/types.ts`:

```typescript
export interface BinaryInfo {
  name: "yt-dlp" | "ffmpeg";
  version: string | null;
  path: string;
  error?: string;
}

export interface BinaryStatusResponse {
  ytDlp: BinaryInfo;
  ffmpeg: BinaryInfo;
}

export interface BinaryUpdateInfo {
  name: "yt-dlp" | "ffmpeg";
  current: string | null;
  latest: string | null;
  updateAvailable: boolean;
  error?: string;
}

export interface BinaryUpdateCheckResponse {
  ytDlp: BinaryUpdateInfo;
  ffmpeg: BinaryUpdateInfo;
}

export interface BinaryUpdateResult {
  binary: "yt-dlp" | "ffmpeg";
  oldVersion: string | null;
  newVersion: string;
}
```

**Step 2: Type-check**

Run: `pnpm -r typecheck`
Expected: No errors

**Step 3: Commit**

```bash
git add packages/shared/src/types.ts
git commit -m "feat(shared): add binary management types"
```

---

## Task 2: Create Binary Manager Utility

**Files:**
- Create: `packages/server/src/lib/binary-manager.ts`
- Test: `packages/server/src/lib/binary-manager.test.ts`

This utility encapsulates all binary operations: version detection, GitHub API calls, download, and replacement.

**Step 1: Write the test file**

```typescript
// packages/server/src/lib/binary-manager.test.ts
import { describe, it, expect, mock, beforeEach, afterEach } from "bun:test";
import type { BinaryInfo, BinaryUpdateInfo } from "@music-player/shared";

// We'll test the exported functions with mocked Bun.spawn
// These tests verify the parsing/logic, not actual binary execution

describe("binary-manager", () => {
  describe("parseYtDlpVersion", () => {
    it("extracts version from yt-dlp --version output", async () => {
      const { parseYtDlpVersion } = await import("./binary-manager.js");
      expect(parseYtDlpVersion("2024.12.23\n")).toBe("2024.12.23");
    });

    it("trims whitespace", async () => {
      const { parseYtDlpVersion } = await import("./binary-manager.js");
      expect(parseYtDlpVersion("  2024.12.23  \n")).toBe("2024.12.23");
    });

    it("returns null for empty output", async () => {
      const { parseYtDlpVersion } = await import("./binary-manager.js");
      expect(parseYtDlpVersion("")).toBeNull();
    });
  });

  describe("parseFfmpegVersion", () => {
    it("extracts version from ffmpeg -version output", async () => {
      const { parseFfmpegVersion } = await import("./binary-manager.js");
      const output =
        "ffmpeg version N-118134-g4d20b5562a-20250109 Copyright (c) 2000-2025 the FFmpeg developers";
      expect(parseFfmpegVersion(output)).toBe("N-118134-g4d20b5562a-20250109");
    });

    it("handles simple version format", async () => {
      const { parseFfmpegVersion } = await import("./binary-manager.js");
      expect(parseFfmpegVersion("ffmpeg version 7.1 Copyright")).toBe("7.1");
    });

    it("returns null for empty output", async () => {
      const { parseFfmpegVersion } = await import("./binary-manager.js");
      expect(parseFfmpegVersion("")).toBeNull();
    });
  });

  describe("getDownloadUrl", () => {
    it("returns correct yt-dlp URL for amd64", async () => {
      const { getDownloadUrl } = await import("./binary-manager.js");
      const url = getDownloadUrl("yt-dlp", "amd64");
      expect(url).toBe(
        "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_linux",
      );
    });

    it("returns correct yt-dlp URL for arm64", async () => {
      const { getDownloadUrl } = await import("./binary-manager.js");
      const url = getDownloadUrl("yt-dlp", "arm64");
      expect(url).toBe(
        "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_linux_aarch64",
      );
    });

    it("returns correct ffmpeg URL for amd64", async () => {
      const { getDownloadUrl } = await import("./binary-manager.js");
      const url = getDownloadUrl("ffmpeg", "amd64");
      expect(url).toBe(
        "https://github.com/yt-dlp/FFmpeg-Builds/releases/latest/download/ffmpeg-master-latest-linux64-gpl.tar.xz",
      );
    });

    it("returns correct ffmpeg URL for arm64", async () => {
      const { getDownloadUrl } = await import("./binary-manager.js");
      const url = getDownloadUrl("ffmpeg", "arm64");
      expect(url).toBe(
        "https://github.com/yt-dlp/FFmpeg-Builds/releases/latest/download/ffmpeg-master-latest-linuxarm64-gpl.tar.xz",
      );
    });
  });
});
```

**Step 2: Run tests to verify they fail**

Run: `bun test packages/server/src/lib/binary-manager.test.ts`
Expected: FAIL — cannot find module

**Step 3: Implement binary-manager.ts**

```typescript
// packages/server/src/lib/binary-manager.ts
import type {
  BinaryInfo,
  BinaryUpdateInfo,
} from "@music-player/shared";
import { rename, unlink, chmod } from "node:fs/promises";

type BinaryName = "yt-dlp" | "ffmpeg";
type Arch = "amd64" | "arm64";

const YT_DLP_BIN = process.env.YT_DLP_PATH || Bun.which("yt-dlp") || "yt-dlp";
const FFMPEG_BIN = process.env.FFMPEG_PATH || Bun.which("ffmpeg") || "ffmpeg";

const GITHUB_API_HEADERS = {
  Accept: "application/vnd.github+json",
  "User-Agent": "SilentiumFM-Updater",
};

const DOWNLOAD_URLS: Record<BinaryName, Record<Arch, string>> = {
  "yt-dlp": {
    amd64: "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_linux",
    arm64: "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_linux_aarch64",
  },
  ffmpeg: {
    amd64:
      "https://github.com/yt-dlp/FFmpeg-Builds/releases/latest/download/ffmpeg-master-latest-linux64-gpl.tar.xz",
    arm64:
      "https://github.com/yt-dlp/FFmpeg-Builds/releases/latest/download/ffmpeg-master-latest-linuxarm64-gpl.tar.xz",
  },
};

const GITHUB_RELEASE_URLS: Record<BinaryName, string> = {
  "yt-dlp": "https://api.github.com/repos/yt-dlp/yt-dlp/releases/latest",
  ffmpeg: "https://api.github.com/repos/yt-dlp/FFmpeg-Builds/releases/latest",
};

// --- Version parsing ---

export function parseYtDlpVersion(output: string): string | null {
  const trimmed = output.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function parseFfmpegVersion(output: string): string | null {
  // ffmpeg version N-118134-g4d20b5562a-20250109 Copyright ...
  // ffmpeg version 7.1 Copyright ...
  const match = output.match(/ffmpeg version (\S+)/);
  return match?.[1] ?? null;
}

export function getDownloadUrl(binary: BinaryName, arch: Arch): string {
  return DOWNLOAD_URLS[binary][arch];
}

function getBinaryPath(binary: BinaryName): string {
  return binary === "yt-dlp" ? YT_DLP_BIN : FFMPEG_BIN;
}

// --- Detect architecture ---

export async function detectArch(): Promise<Arch> {
  const proc = Bun.spawn(["uname", "-m"], { stdout: "pipe", stderr: "pipe" });
  const output = await new Response(proc.stdout).text();
  const arch = output.trim();
  if (arch === "x86_64" || arch === "amd64") return "amd64";
  if (arch === "aarch64" || arch === "arm64") return "arm64";
  throw new Error(`Unsupported architecture: ${arch}`);
}

// --- Get installed version ---

async function runVersionCommand(
  command: string[],
): Promise<string> {
  try {
    const proc = Bun.spawn(command, { stdout: "pipe", stderr: "pipe" });
    const output = await new Response(proc.stdout).text();
    await proc.exited;
    return output;
  } catch {
    return "";
  }
}

export async function getBinaryInfo(binary: BinaryName): Promise<BinaryInfo> {
  const path = getBinaryPath(binary);
  try {
    if (binary === "yt-dlp") {
      const output = await runVersionCommand([path, "--version"]);
      const version = parseYtDlpVersion(output);
      return { name: binary, version, path };
    }
    const output = await runVersionCommand([path, "-version"]);
    const version = parseFfmpegVersion(output);
    return { name: binary, version, path };
  } catch (err) {
    return {
      name: binary,
      version: null,
      path,
      error: err instanceof Error ? err.message : "Unknown error",
    };
  }
}

// --- Check latest version from GitHub ---

async function fetchLatestRelease(binary: BinaryName): Promise<string | null> {
  const url = GITHUB_RELEASE_URLS[binary];
  const res = await fetch(url, { headers: GITHUB_API_HEADERS });
  if (!res.ok) return null;
  const data = (await res.json()) as { tag_name?: string };
  return data.tag_name ?? null;
}

export async function checkUpdate(binary: BinaryName): Promise<BinaryUpdateInfo> {
  const info = await getBinaryInfo(binary);
  try {
    const latest = await fetchLatestRelease(binary);
    const updateAvailable =
      latest !== null && info.version !== null && latest !== info.version;
    return {
      name: binary,
      current: info.version,
      latest,
      updateAvailable,
    };
  } catch (err) {
    return {
      name: binary,
      current: info.version,
      latest: null,
      updateAvailable: false,
      error: err instanceof Error ? err.message : "Failed to check updates",
    };
  }
}

// --- Download and replace binary ---

export async function updateBinary(binary: BinaryName): Promise<{
  oldVersion: string | null;
  newVersion: string;
}> {
  const arch = await detectArch();
  const binaryPath = getBinaryPath(binary);
  const oldInfo = await getBinaryInfo(binary);
  const downloadUrl = getDownloadUrl(binary, arch);

  if (binary === "yt-dlp") {
    return updateYtDlp(downloadUrl, binaryPath, oldInfo.version);
  }
  return updateFfmpeg(downloadUrl, binaryPath, oldInfo.version);
}

async function updateYtDlp(
  downloadUrl: string,
  binaryPath: string,
  oldVersion: string | null,
): Promise<{ oldVersion: string | null; newVersion: string }> {
  const tmpPath = `${binaryPath}.tmp`;

  try {
    // Download
    const res = await fetch(downloadUrl, { redirect: "follow" });
    if (!res.ok) throw new Error(`Download failed: HTTP ${res.status}`);
    await Bun.write(tmpPath, res);

    // Make executable
    await chmod(tmpPath, 0o755);

    // Verify the new binary works
    const output = await runVersionCommand([tmpPath, "--version"]);
    const newVersion = parseYtDlpVersion(output);
    if (!newVersion) {
      throw new Error("Downloaded binary failed version check");
    }

    // Atomic replace
    await rename(tmpPath, binaryPath);

    return { oldVersion, newVersion };
  } catch (err) {
    // Clean up temp file on failure
    try {
      await unlink(tmpPath);
    } catch {
      // Ignore cleanup errors
    }
    throw err;
  }
}

async function updateFfmpeg(
  downloadUrl: string,
  binaryPath: string,
  oldVersion: string | null,
): Promise<{ oldVersion: string | null; newVersion: string }> {
  const tmpArchive = "/tmp/ffmpeg-update.tar.xz";
  const tmpExtract = "/tmp/ffmpeg-update-extract";

  try {
    // Download tar.xz
    const res = await fetch(downloadUrl, { redirect: "follow" });
    if (!res.ok) throw new Error(`Download failed: HTTP ${res.status}`);
    await Bun.write(tmpArchive, res);

    // Extract
    const mkdirProc = Bun.spawn(["mkdir", "-p", tmpExtract], {
      stdout: "pipe",
      stderr: "pipe",
    });
    await mkdirProc.exited;

    const extractProc = Bun.spawn(
      ["tar", "-xJf", tmpArchive, "-C", tmpExtract, "--strip-components=1"],
      { stdout: "pipe", stderr: "pipe" },
    );
    const extractExit = await extractProc.exited;
    if (extractExit !== 0) {
      throw new Error("Failed to extract FFmpeg archive");
    }

    const extractedFfmpeg = `${tmpExtract}/bin/ffmpeg`;
    const extractedFfprobe = `${tmpExtract}/bin/ffprobe`;

    // Verify the new binary works
    const output = await runVersionCommand([extractedFfmpeg, "-version"]);
    const newVersion = parseFfmpegVersion(output);
    if (!newVersion) {
      throw new Error("Downloaded FFmpeg failed version check");
    }

    // Determine ffprobe path (same directory as ffmpeg)
    const ffmpegDir = binaryPath.substring(0, binaryPath.lastIndexOf("/"));
    const ffprobePath = `${ffmpegDir}/ffprobe`;

    // Install both binaries
    const installFfmpeg = Bun.spawn(
      ["install", "-m", "0755", extractedFfmpeg, binaryPath],
      { stdout: "pipe", stderr: "pipe" },
    );
    const installFfmpegExit = await installFfmpeg.exited;
    if (installFfmpegExit !== 0) {
      throw new Error("Failed to install ffmpeg binary");
    }

    const installFfprobe = Bun.spawn(
      ["install", "-m", "0755", extractedFfprobe, ffprobePath],
      { stdout: "pipe", stderr: "pipe" },
    );
    const installFfprobeExit = await installFfprobe.exited;
    if (installFfprobeExit !== 0) {
      throw new Error("Failed to install ffprobe binary");
    }

    return { oldVersion, newVersion };
  } finally {
    // Clean up temp files
    const cleanProc = Bun.spawn(["rm", "-rf", tmpArchive, tmpExtract], {
      stdout: "pipe",
      stderr: "pipe",
    });
    await cleanProc.exited;
  }
}
```

**Step 4: Run tests to verify they pass**

Run: `bun test packages/server/src/lib/binary-manager.test.ts`
Expected: All tests PASS

**Step 5: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors. Fix any lint issues with `pnpm lint:fix`.

**Step 6: Commit**

```bash
git add packages/server/src/lib/binary-manager.ts packages/server/src/lib/binary-manager.test.ts
git commit -m "feat(server): add binary manager utility for yt-dlp and FFmpeg"
```

---

## Task 3: Create Admin Binaries Route

**Files:**
- Create: `packages/server/src/routes/internal/admin-binaries.ts`
- Modify: `packages/server/src/routes/internal/index.ts` (mount the new sub-app)
- Test: `packages/server/src/routes/internal/admin-binaries.test.ts`

**Reference:**
- Route pattern: see `packages/server/src/routes/internal/admin-users.ts`
- Validation: use `validateBody()` from `../../lib/validate.js` with `c.get("body")`
- Types: `AdminEnv` from `../../lib/middleware.js`
- Stop playback: `stopAudio()` from `../../lib/stream-session.js`, `setAppState()` from `../../lib/app-state.js`, `broadcastAudioFinished()` and `broadcastNowPlayingChanged()` from `../../lib/broadcast.js`

**Step 1: Write the test file**

```typescript
// packages/server/src/routes/internal/admin-binaries.test.ts
import { describe, it, expect, mock, beforeEach } from "bun:test";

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
  updateBinary: mock(async (binary: string) => ({
    oldVersion: "2024.12.23",
    newVersion: "2025.01.15",
  })),
}));

// Mock stream-session
mock.module("../../lib/stream-session.js", () => ({
  stopAudio: mock(() => {}),
}));

// Mock broadcast
mock.module("../../lib/broadcast.js", () => ({
  broadcastAudioFinished: mock(() => {}),
  broadcastNowPlayingChanged: mock(() => {}),
}));

// Mock app-state
mock.module("../../lib/app-state.js", () => ({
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
      const body = await res.json();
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
      const body = await res.json();
      expect(body.success).toBe(true);
      expect(body.data.ytDlp.updateAvailable).toBe(true);
      expect(body.data.ffmpeg.updateAvailable).toBe(true);
    });
  });

  describe("POST /admin/binaries/update", () => {
    it("updates the specified binary", async () => {
      const res = await app.request("/admin/binaries/update", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ session_id: "test", binary: "yt-dlp" }),
      });
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.success).toBe(true);
      expect(body.data.binary).toBe("yt-dlp");
      expect(body.data.newVersion).toBe("2025.01.15");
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
```

**Step 2: Run tests to verify they fail**

Run: `bun test packages/server/src/routes/internal/admin-binaries.test.ts`
Expected: FAIL — cannot find `admin-binaries.js`

**Step 3: Implement admin-binaries.ts**

```typescript
// packages/server/src/routes/internal/admin-binaries.ts
import { Hono } from "hono";
import { z } from "zod";
import type {
  BinaryStatusResponse,
  BinaryUpdateCheckResponse,
  BinaryUpdateResult,
} from "@music-player/shared";
import type { AdminEnv } from "../../lib/middleware.js";
import { getBinaryInfo, checkUpdate, updateBinary } from "../../lib/binary-manager.js";
import { stopAudio } from "../../lib/stream-session.js";
import { setAppState } from "../../lib/app-state.js";
import { broadcastAudioFinished, broadcastNowPlayingChanged } from "../../lib/broadcast.js";
import { validateBody } from "../../lib/validate.js";

const app = new Hono<AdminEnv>();

// POST /admin/binaries/status — get installed versions
app.post("/status", async (c): Promise<Response> => {
  const [ytDlp, ffmpeg] = await Promise.all([
    getBinaryInfo("yt-dlp"),
    getBinaryInfo("ffmpeg"),
  ]);

  const data: BinaryStatusResponse = { ytDlp, ffmpeg };
  return c.json({ success: true, data });
});

// POST /admin/binaries/check-updates — compare installed vs GitHub latest
app.post("/check-updates", async (c): Promise<Response> => {
  const [ytDlp, ffmpeg] = await Promise.all([
    checkUpdate("yt-dlp"),
    checkUpdate("ffmpeg"),
  ]);

  const data: BinaryUpdateCheckResponse = { ytDlp, ffmpeg };
  return c.json({ success: true, data });
});

// POST /admin/binaries/update — update a specific binary
const updateSchema = z.object({
  binary: z.enum(["yt-dlp", "ffmpeg"]),
});

app.post("/update", async (c): Promise<Response> => {
  const body = c.get("body");
  const [data, error] = validateBody(updateSchema, body, c);
  if (error) return error;

  try {
    // Stop playback first
    stopAudio();
    setAppState("now_playing_id", "");
    broadcastAudioFinished();
    broadcastNowPlayingChanged(null);

    const result = await updateBinary(data.binary);

    const response: BinaryUpdateResult = {
      binary: data.binary,
      oldVersion: result.oldVersion,
      newVersion: result.newVersion,
    };

    return c.json({ success: true, data: response });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Update failed";
    return c.json({ success: false, error: message }, 500);
  }
});

export { app as adminBinariesRoutes };
```

**Step 4: Mount the route in internal/index.ts**

Add import and mount line to `packages/server/src/routes/internal/index.ts`:

```typescript
// Add import at the top with other admin route imports:
import { adminBinariesRoutes } from "./admin-binaries.js";

// Add mount line after other admin routes:
app.route("/admin/binaries", adminBinariesRoutes);
```

**Step 5: Run tests to verify they pass**

Run: `bun test packages/server/src/routes/internal/admin-binaries.test.ts`
Expected: All tests PASS

**Step 6: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors. Fix any lint issues with `pnpm lint:fix`.

**Step 7: Commit**

```bash
git add packages/server/src/routes/internal/admin-binaries.ts packages/server/src/routes/internal/admin-binaries.test.ts packages/server/src/routes/internal/index.ts
git commit -m "feat(server): add admin binaries routes for version check and update"
```

---

## Task 4: Add Web Server Functions

**Files:**
- Modify: `packages/web/src/lib/admin.ts`

**Reference:**
- Existing server functions in `packages/web/src/lib/admin.ts` (e.g., `fetchSettings`, `updateSettings`)
- `forwardToServer()` from `./internal-api.js`
- `getCookie()` from `vinxi/http`
- `createServerFn()` from `@tanstack/react-start`

**Step 1: Add binary server functions to admin.ts**

Add these at the end of `packages/web/src/lib/admin.ts`:

```typescript
// --- Binary Management ---

export const fetchBinaryStatus = createServerFn().handler(
  async (): Promise<BinaryStatusResponse> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<BinaryStatusResponse>("/admin/binaries/status", {
      session_id: sessionId,
    });
  },
);

export const checkBinaryUpdates = createServerFn().handler(
  async (): Promise<BinaryUpdateCheckResponse> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<BinaryUpdateCheckResponse>(
      "/admin/binaries/check-updates",
      { session_id: sessionId },
    );
  },
);

const updateBinarySchema = z.object({
  binary: z.enum(["yt-dlp", "ffmpeg"]),
});

export const updateBinary = createServerFn({ method: "POST" })
  .inputValidator(updateBinarySchema)
  .handler(async ({ data }): Promise<BinaryUpdateResult> => {
    const sessionId = getCookie("session_id");
    if (!sessionId) throw new Error("Not authenticated");
    return forwardToServer<BinaryUpdateResult>("/admin/binaries/update", {
      session_id: sessionId,
      ...data,
    });
  });
```

Also add the type imports at the top of the file:

```typescript
import type {
  BinaryStatusResponse,
  BinaryUpdateCheckResponse,
  BinaryUpdateResult,
} from "@music-player/shared";
```

**Step 2: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 3: Commit**

```bash
git add packages/web/src/lib/admin.ts
git commit -m "feat(web): add binary management server functions"
```

---

## Task 5: Add System Binaries UI Section

**Files:**
- Modify: `packages/web/src/routes/_app/admin/settings.tsx`

**Reference:**
- Existing settings page structure: `PageWrapper` + `AdminNav` + cards
- Query/mutation patterns from `packages/web/src/routes/_app/admin/users.tsx`
- Tailwind classes used in the existing settings page for consistency

**Step 1: Update the settings page**

Replace the entire `SettingsPage` component in `packages/web/src/routes/_app/admin/settings.tsx`. The new version adds a "System Binaries" section below the existing "Daily Song Limit" card:

```typescript
import type {
  AppSettings,
  BinaryStatusResponse,
  BinaryUpdateCheckResponse,
  BinaryUpdateResult,
} from "@music-player/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { type FormEvent, type ReactNode, useEffect, useState } from "react";
import { AdminNav } from "../../../components/AdminNav.js";
import { PageWrapper } from "../../../components/PageWrapper.js";
import {
  checkBinaryUpdates,
  fetchBinaryStatus,
  fetchSettings,
  requireAdmin,
  updateBinary,
  updateSettings,
} from "../../../lib/admin.js";

export const Route = createFileRoute("/_app/admin/settings")({
  beforeLoad: async ({ context }) => {
    if (!context.user?.is_admin) {
      throw redirect({ to: "/" });
    }
    const result = await requireAdmin();
    if (!result) {
      throw redirect({ to: "/" });
    }
  },
  component: SettingsPage,
});

function SettingsPage(): ReactNode {
  const queryClient = useQueryClient();

  // --- Daily Song Limit ---
  const { data: settings } = useQuery<AppSettings>({
    queryKey: ["admin", "settings"],
    queryFn: () => fetchSettings(),
  });

  const mutation = useMutation({
    mutationFn: (data: { daily_song_limit: number }) => updateSettings({ data }),
    onSuccess: (updated) => {
      queryClient.setQueryData(["admin", "settings"], updated);
    },
  });

  const [limitInput, setLimitInput] = useState<string>("");

  useEffect(() => {
    if (settings !== undefined && limitInput === "") {
      setLimitInput(String(settings.daily_song_limit));
    }
  }, [settings, limitInput]);

  function handleSubmit(e: FormEvent): void {
    e.preventDefault();
    const value = Number.parseInt(limitInput, 10);
    if (Number.isNaN(value) || value < 0 || value > 100) return;
    mutation.mutate({ daily_song_limit: value });
  }

  return (
    <PageWrapper title="App Settings" subtitle="Configure application behavior">
      <AdminNav />
      <div className="flex flex-col gap-4">
        {/* Daily Song Limit */}
        <div className="rounded-xl bg-surface p-4 flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <span className="text-sm font-semibold text-text-primary">
              Daily Song Limit
            </span>
            <span className="text-xs text-text-muted">
              Maximum songs a normal user can add per day. Set to 0 for unlimited.
            </span>
          </div>
          <form onSubmit={handleSubmit} className="flex items-center gap-3">
            <input
              type="number"
              min={0}
              max={100}
              value={limitInput}
              onChange={(e) => setLimitInput(e.target.value)}
              className="w-24 rounded-lg border border-border bg-surface-elevated px-3 py-2 text-sm text-text-primary focus:outline-none focus:ring-1 focus:ring-green-accent"
              placeholder={String(settings?.daily_song_limit ?? 5)}
            />
            <button
              type="submit"
              disabled={mutation.isPending}
              className="rounded-lg bg-green-accent px-4 py-2 text-xs font-semibold text-black transition-opacity hover:opacity-90 disabled:opacity-40"
            >
              {mutation.isPending ? "Saving..." : "Save"}
            </button>
            {mutation.isSuccess && (
              <span className="text-xs text-green-accent">Saved</span>
            )}
          </form>
          <p className="text-xs text-text-muted">
            Current limit:{" "}
            <span className="font-semibold text-text-primary">
              {settings?.daily_song_limit === 0
                ? "Unlimited"
                : (settings?.daily_song_limit ?? "—")}
            </span>
          </p>
        </div>

        {/* System Binaries */}
        <BinariesSection />
      </div>
    </PageWrapper>
  );
}

// --- Binaries Section ---

type UpdateState = "idle" | "stopping" | "downloading" | "verifying" | "done" | "error";

const updateStateLabels: Record<UpdateState, string> = {
  idle: "",
  stopping: "Stopping playback...",
  downloading: "Downloading update...",
  verifying: "Verifying...",
  done: "Updated successfully",
  error: "Update failed",
};

function BinariesSection(): ReactNode {
  const { data: status, isLoading: statusLoading } = useQuery<BinaryStatusResponse>({
    queryKey: ["admin", "binaries", "status"],
    queryFn: () => fetchBinaryStatus(),
  });

  const [updateCheck, setUpdateCheck] = useState<BinaryUpdateCheckResponse | null>(null);
  const [ytDlpState, setYtDlpState] = useState<UpdateState>("idle");
  const [ffmpegState, setFfmpegState] = useState<UpdateState>("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const queryClient = useQueryClient();

  const checkMutation = useMutation({
    mutationFn: () => checkBinaryUpdates(),
    onSuccess: (data) => {
      setUpdateCheck(data);
    },
  });

  const updateMutation = useMutation({
    mutationFn: (binary: "yt-dlp" | "ffmpeg") => {
      const setStateForBinary = binary === "yt-dlp" ? setYtDlpState : setFfmpegState;
      setStateForBinary("stopping");
      setErrorMessage(null);
      setTimeout(() => setStateForBinary("downloading"), 500);
      return updateBinary({ data: { binary } });
    },
    onSuccess: (_data, binary) => {
      const setStateForBinary = binary === "yt-dlp" ? setYtDlpState : setFfmpegState;
      setStateForBinary("done");
      // Refresh status and clear update check
      queryClient.invalidateQueries({ queryKey: ["admin", "binaries", "status"] });
      setUpdateCheck(null);
    },
    onError: (err: Error, binary) => {
      const setStateForBinary = binary === "yt-dlp" ? setYtDlpState : setFfmpegState;
      setStateForBinary("error");
      setErrorMessage(err.message);
    },
  });

  return (
    <div className="rounded-xl bg-surface p-4 flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <span className="text-sm font-semibold text-text-primary">
          System Binaries
        </span>
        <span className="text-xs text-text-muted">
          Manage yt-dlp and FFmpeg versions used for audio streaming.
        </span>
      </div>

      {/* Binary cards */}
      <div className="flex flex-col gap-3">
        <BinaryCard
          label="yt-dlp"
          version={status?.ytDlp.version ?? null}
          path={status?.ytDlp.path}
          loading={statusLoading}
          update={updateCheck?.ytDlp ?? null}
          updateState={ytDlpState}
          onUpdate={() => updateMutation.mutate("yt-dlp")}
          disabled={updateMutation.isPending}
        />
        <BinaryCard
          label="FFmpeg"
          version={status?.ffmpeg.version ?? null}
          path={status?.ffmpeg.path}
          loading={statusLoading}
          update={updateCheck?.ffmpeg ?? null}
          updateState={ffmpegState}
          onUpdate={() => updateMutation.mutate("ffmpeg")}
          disabled={updateMutation.isPending}
        />
      </div>

      {/* Error message */}
      {errorMessage && (
        <p className="text-xs text-red-400">{errorMessage}</p>
      )}

      {/* Check for updates button */}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => checkMutation.mutate()}
          disabled={checkMutation.isPending || updateMutation.isPending}
          className="rounded-lg bg-surface-elevated px-4 py-2 text-xs font-semibold text-text-primary border border-border transition-opacity hover:opacity-90 disabled:opacity-40"
        >
          {checkMutation.isPending ? "Checking..." : "Check for Updates"}
        </button>
        {checkMutation.isSuccess && !updateCheck?.ytDlp.updateAvailable && !updateCheck?.ffmpeg.updateAvailable && (
          <span className="text-xs text-green-accent">Everything is up to date</span>
        )}
      </div>

      <p className="text-xs text-text-muted">
        Playback will be stopped before updating binaries.
      </p>
    </div>
  );
}

// --- Binary Card ---

interface BinaryCardProps {
  label: string;
  version: string | null;
  path?: string;
  loading: boolean;
  update: { current: string | null; latest: string | null; updateAvailable: boolean } | null;
  updateState: UpdateState;
  onUpdate: () => void;
  disabled: boolean;
}

function BinaryCard({
  label,
  version,
  loading,
  update,
  updateState,
  onUpdate,
  disabled,
}: BinaryCardProps): ReactNode {
  return (
    <div className="rounded-lg bg-surface-elevated p-3 flex items-center justify-between gap-3">
      <div className="flex flex-col gap-0.5">
        <span className="text-sm font-semibold text-text-primary">{label}</span>
        {loading ? (
          <span className="text-xs text-text-muted">Loading...</span>
        ) : version ? (
          <span className="text-xs text-text-muted font-mono">{version}</span>
        ) : (
          <span className="text-xs text-red-400">Not found</span>
        )}

        {/* Update info */}
        {update?.updateAvailable && updateState === "idle" && (
          <span className="text-xs text-amber-400">
            Update available: {update.latest}
          </span>
        )}

        {/* Update progress */}
        {updateState !== "idle" && updateState !== "done" && updateState !== "error" && (
          <span className="text-xs text-blue-400">
            {updateStateLabels[updateState]}
          </span>
        )}

        {updateState === "done" && (
          <span className="text-xs text-green-accent">
            {updateStateLabels[updateState]}
          </span>
        )}

        {updateState === "error" && (
          <span className="text-xs text-red-400">
            {updateStateLabels[updateState]}
          </span>
        )}
      </div>

      {/* Update button */}
      {update?.updateAvailable && (updateState === "idle" || updateState === "error") && (
        <button
          type="button"
          onClick={onUpdate}
          disabled={disabled}
          className="rounded-lg bg-green-accent px-3 py-1.5 text-xs font-semibold text-black transition-opacity hover:opacity-90 disabled:opacity-40"
        >
          Update
        </button>
      )}
    </div>
  );
}
```

**Step 2: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors. Fix any lint issues with `pnpm lint:fix`.

**Step 3: Commit**

```bash
git add packages/web/src/routes/_app/admin/settings.tsx
git commit -m "feat(web): add system binaries section to admin settings page"
```

---

## Task 6: Integration Verification

**Files:** None (verification only)

**Step 1: Run all server tests**

Run: `bun test packages/server/src`
Expected: All tests PASS (including new binary-manager and admin-binaries tests)

**Step 2: Run all web tests**

Run: `pnpm test:web`
Expected: All tests PASS

**Step 3: Full type-check**

Run: `pnpm -r typecheck`
Expected: No errors across all packages

**Step 4: Full lint**

Run: `pnpm lint`
Expected: No errors

**Step 5: Verify the settings page loads**

Start both servers: `pnpm dev`
Navigate to `/admin/settings` as an admin user.
Verify:
- Daily Song Limit section still works
- System Binaries section appears below it
- Both binaries show their current version (or "Not found" if running outside Docker)
- "Check for Updates" button triggers GitHub API check
- If update available, "Update" button appears
- Clicking "Update" stops playback, downloads, and replaces the binary

**Step 6: Final commit if any fixes were needed**

```bash
git add -A
git commit -m "fix: address integration issues for binary management feature"
```
