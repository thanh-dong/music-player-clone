import { chmodSync, readFileSync } from "node:fs";
import { rename, unlink } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import type { CookieStatus, CookieStatusResponse } from "@music-player/shared";
import {
  COOKIES_MAX_FILE_SIZE_BYTES,
  COOKIES_VALIDATION_TIMEOUT_MS,
  COOKIES_VALIDATION_VIDEO_ID,
} from "@music-player/shared";
import { DATABASE_PATH } from "./config.js";
import { getAppState, setAppState } from "./slack-notify.js";

const COOKIES_FILENAME = "cookies.txt";
const NETSCAPE_HEADER = "# Netscape HTTP Cookie File";
const YT_DLP_BIN = process.env.YT_DLP_PATH || Bun.which("yt-dlp") || "yt-dlp";

// Characters that could enable command injection via shell interpretation.
// NOTE: & is safe — cookie values are read from a file by yt-dlp, not passed through a shell.
const SHELL_METACHAR_PATTERN = /[|;$`\r]/;

// --- Path helpers ---

function getCookiesDir(): string {
  return dirname(resolve(DATABASE_PATH));
}

function getCookiesAbsPath(): string {
  return resolve(getCookiesDir(), COOKIES_FILENAME);
}

/** Returns the cookies file path if it exists and status is active, null otherwise. */
export function getCookiesFilePath(): string | null {
  // Check DB status first — respect admin delete/expired state
  const status = getAppState("cookie_status");
  if (status !== "active") return null;

  const path = getCookiesAbsPath();
  try {
    const file = Bun.file(path);
    if (file.size > 0) return path;
    return null;
  } catch {
    return null;
  }
}

export function cookiesFileExists(): boolean {
  return getCookiesFilePath() !== null;
}

// --- Status ---

export function getCookieStatus(): CookieStatusResponse {
  const status = (getAppState("cookie_status") as CookieStatus) ?? "none";
  // If status says active/expired but file is gone, reset
  if (status !== "none" && !cookiesFileExists()) {
    setAppState("cookie_status", "none");
    return { status: "none", uploadedAt: null, lastValidatedAt: null, expiresAt: null };
  }

  let expiresAt: string | null = null;

  if (status !== "none") {
    try {
      const content = readFileSync(getCookiesAbsPath(), "utf8");
      expiresAt = getCookieExpiresAt(content);
    } catch {
      expiresAt = null;
    }
  }

  return {
    status: status === "active" || status === "expired" ? status : "none",
    uploadedAt: getAppState("cookie_uploaded_at"),
    lastValidatedAt: getAppState("cookie_last_validated_at"),
    expiresAt,
  };
}

export function getCookieExpiresAt(content: string): string | null {
  let latestExpirationSeconds = 0;

  for (const rawLine of content.split("\n")) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;

    const fields = line.split("\t");
    if (fields.length !== 7) continue;

    const expirationSeconds = Number.parseInt(fields[4] ?? "", 10);
    if (!Number.isFinite(expirationSeconds) || expirationSeconds <= 0) continue;

    latestExpirationSeconds = Math.max(latestExpirationSeconds, expirationSeconds);
  }

  if (latestExpirationSeconds === 0) return null;

  return new Date(latestExpirationSeconds * 1000).toISOString();
}

export function markCookiesExpired(): void {
  if (cookiesFileExists()) {
    setAppState("cookie_status", "expired");
  }
}

// --- Sanitization (security-critical) ---

interface SanitizeResult {
  success: true;
  content: string;
}

interface SanitizeError {
  success: false;
  error: string;
}

export function sanitizeCookieContent(raw: string): SanitizeResult | SanitizeError {
  // Strip BOM
  const cleaned = raw.replace(/^\uFEFF/, "");
  const lines = cleaned.split("\n");
  const outputLines: string[] = [NETSCAPE_HEADER];
  let validCount = 0;

  for (const rawLine of lines) {
    const line = rawLine.trimEnd();

    // Skip empty lines and comments
    if (line === "" || line.startsWith("#")) continue;

    // Each cookie line must have exactly 7 tab-separated fields:
    // domain, flag, path, secure, expiration, name, value
    const fields = line.split("\t");
    if (fields.length !== 7) {
      continue; // Skip malformed lines silently
    }

    const [domain, flag, path, secure, expiration, name, value] = fields;

    // Reject domain with path traversal
    if (domain.includes("..")) {
      continue;
    }

    // Reject shell metacharacters in any field
    for (const field of fields) {
      if (SHELL_METACHAR_PATTERN.test(field)) {
        return { success: false, error: "Cookie file contains disallowed characters" };
      }
    }

    // Validate field formats loosely
    if (flag !== "TRUE" && flag !== "FALSE") continue;
    if (secure !== "TRUE" && secure !== "FALSE") continue;
    if (!/^\d+$/.test(expiration)) continue;
    if (name.length === 0) continue;

    outputLines.push(`${domain}\t${flag}\t${path}\t${secure}\t${expiration}\t${name}\t${value}`);
    validCount++;
  }

  if (validCount === 0) {
    return { success: false, error: "No valid cookie entries found in file" };
  }

  return { success: true, content: `${outputLines.join("\n")}\n` };
}

// --- Validation (runs yt-dlp to check session) ---

export async function validateCookiesFile(
  filePath: string,
): Promise<{ valid: boolean; error?: string }> {
  const videoUrl = `https://www.youtube.com/watch?v=${COOKIES_VALIDATION_VIDEO_ID}`;
  // Use the same flags as the actual playback yt-dlp invocation.
  // --js-runtimes node is critical: with cookies, YouTube sends a JS
  // challenge; without a runtime to solve it, only storyboard images
  // are returned and format selection fails.
  const args = [
    "--cookies",
    filePath,
    "--print",
    "title",
    "--no-playlist",
    "--no-warnings",
    "--no-check-certificate",
    "--no-check-formats",
    "--force-ipv4",
    "--ignore-config",
    "--js-runtimes",
    "node",
    "--skip-download",
    "--socket-timeout",
    "10",
    videoUrl,
  ];

  try {
    const proc = Bun.spawn([YT_DLP_BIN, ...args], {
      stdout: "pipe",
      stderr: "pipe",
    });

    const timeoutId = setTimeout(() => {
      proc.kill();
    }, COOKIES_VALIDATION_TIMEOUT_MS);

    const [stdout, stderr] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
    ]);
    const exitCode = await proc.exited;
    clearTimeout(timeoutId);

    if (exitCode !== 0) {
      console.log(`[cookie-manager] Validation failed (exit ${exitCode}): ${stderr.trim()}`);
      return { valid: false, error: `yt-dlp validation failed: ${stderr.trim().slice(0, 200)}` };
    }

    const title = stdout.trim();
    if (!title) {
      return { valid: false, error: "Validation response missing title" };
    }

    return { valid: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Validation failed";
    return { valid: false, error: message };
  }
}

// --- Upload (atomic write with validation) ---

export async function uploadCookies(
  base64Content: string,
): Promise<{ success: true } | { success: false; error: string }> {
  // Decode base64
  let raw: string;
  try {
    raw = atob(base64Content);
  } catch {
    return { success: false, error: "Invalid base64 encoding" };
  }

  // Check size
  if (new TextEncoder().encode(raw).length > COOKIES_MAX_FILE_SIZE_BYTES) {
    return { success: false, error: "File exceeds maximum size (100KB)" };
  }

  // Sanitize
  const sanitized = sanitizeCookieContent(raw);
  if (!sanitized.success) {
    return { success: false, error: sanitized.error };
  }

  const cookiesPath = getCookiesAbsPath();
  const tmpPath = `${cookiesPath}.tmp`;

  try {
    // Write to temp file
    await Bun.write(tmpPath, sanitized.content);
    chmodSync(tmpPath, 0o600);

    // Validate with yt-dlp
    const validation = await validateCookiesFile(tmpPath);
    if (!validation.valid) {
      return { success: false, error: validation.error ?? "Cookie validation failed" };
    }

    // Atomic rename
    await rename(tmpPath, cookiesPath);
    chmodSync(cookiesPath, 0o600);

    // Update state
    const now = new Date().toISOString();
    setAppState("cookie_status", "active");
    setAppState("cookie_uploaded_at", now);
    setAppState("cookie_last_validated_at", now);

    console.log("[cookie-manager] Cookies uploaded and validated successfully");
    return { success: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Upload failed";
    console.error("[cookie-manager] Upload failed:", message);
    return { success: false, error: message };
  } finally {
    // Clean up temp file if it still exists
    try {
      await unlink(tmpPath);
    } catch {
      // Already renamed or doesn't exist
    }
  }
}

// --- Delete ---

export async function deleteCookies(): Promise<void> {
  const cookiesPath = getCookiesAbsPath();
  try {
    await unlink(cookiesPath);
  } catch {
    // File doesn't exist, that's fine
  }
  setAppState("cookie_status", "none");
  setAppState("cookie_uploaded_at", "");
  setAppState("cookie_last_validated_at", "");
  console.log("[cookie-manager] Cookies deleted");
}
