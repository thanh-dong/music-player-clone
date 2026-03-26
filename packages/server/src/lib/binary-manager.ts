import type {
  BinaryInfo,
  BinaryUpdateInfo,
  BinaryUpdateProgress,
  BinaryUpdateStep,
} from "@music-player/shared";

type BinaryName = "yt-dlp" | "ffmpeg";
type Arch = "amd64" | "arm64";

const YT_DLP_BIN = process.env.YT_DLP_PATH || Bun.which("yt-dlp") || "yt-dlp";
const FFMPEG_BIN = process.env.FFMPEG_PATH || Bun.which("ffmpeg") || "ffmpeg";

const DOWNLOAD_URLS: Record<"ffmpeg", Record<Arch, string>> = {
  ffmpeg: {
    amd64:
      "https://github.com/yt-dlp/FFmpeg-Builds/releases/latest/download/ffmpeg-master-latest-linux64-gpl.tar.xz",
    arm64:
      "https://github.com/yt-dlp/FFmpeg-Builds/releases/latest/download/ffmpeg-master-latest-linuxarm64-gpl.tar.xz",
  },
};

// Use release redirect + atom feed instead of GitHub API (no rate limit)
const RELEASE_REDIRECT_URL = "https://github.com/yt-dlp/yt-dlp/releases/latest";
const FFMPEG_ATOM_FEED_URL = "https://github.com/yt-dlp/FFmpeg-Builds/releases.atom";

// --- Constants ---

const UPDATE_TIMEOUT_MS = 5 * 60 * 1000; // 5 minutes

// --- In-memory state ---

interface BinaryState {
  lastCheck: string | null;
  lastCheckResult: BinaryUpdateInfo | null;
  updating: boolean;
  lastUpdateStep: BinaryUpdateStep | null;
  lastUpdateError: string | null;
  abortController: AbortController | null;
}

const state: Record<BinaryName, BinaryState> = {
  "yt-dlp": {
    lastCheck: null,
    lastCheckResult: null,
    updating: false,
    lastUpdateStep: null,
    lastUpdateError: null,
    abortController: null,
  },
  ffmpeg: {
    lastCheck: null,
    lastCheckResult: null,
    updating: false,
    lastUpdateStep: null,
    lastUpdateError: null,
    abortController: null,
  },
};

export function getBinaryState(binary: BinaryName): BinaryState {
  return state[binary];
}

export function isAnyUpdateRunning(): BinaryName | null {
  if (state["yt-dlp"].updating) return "yt-dlp";
  if (state.ffmpeg.updating) return "ffmpeg";
  return null;
}

/** Returns true if playback should be blocked (binary update in progress). */
export function isPlaybackBlocked(): boolean {
  return state["yt-dlp"].updating || state.ffmpeg.updating;
}

// --- Version parsing ---

export function parseYtDlpVersion(output: string): string | null {
  const trimmed = output.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function parseFfmpegVersion(output: string): string | null {
  const match = output.match(/ffmpeg version (\S+)/);
  return match?.[1] ?? null;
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

async function runCommand(
  command: string[],
): Promise<{ stdout: string; stderr: string; exitCode: number }> {
  try {
    const proc = Bun.spawn(command, { stdout: "pipe", stderr: "pipe" });
    const [stdout, stderr] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
    ]);
    const exitCode = await proc.exited;
    return { stdout, stderr, exitCode };
  } catch {
    return { stdout: "", stderr: "", exitCode: 1 };
  }
}

export async function getBinaryInfo(binary: BinaryName): Promise<BinaryInfo> {
  const path = getBinaryPath(binary);
  try {
    if (binary === "yt-dlp") {
      const { stdout } = await runCommand([path, "--version"]);
      const version = parseYtDlpVersion(stdout);
      return { name: binary, version, path };
    }
    const { stdout } = await runCommand([path, "-version"]);
    const version = parseFfmpegVersion(stdout);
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

/** Extract YYYYMMDD build date from FFmpeg version like "N-123273-gc1263a3dd9-20260308" */
export function extractFfmpegBuildDate(version: string): string | null {
  const match = version.match(/(\d{8})$/);
  return match?.[1] ?? null;
}

async function fetchLatestRelease(
  binary: BinaryName,
): Promise<{ version: string; publishedDate: string | null }> {
  if (binary === "yt-dlp") {
    return fetchYtDlpLatest();
  }
  return fetchFfmpegLatest();
}

/** Get latest yt-dlp version from release redirect (no API, no rate limit). */
async function fetchYtDlpLatest(): Promise<{ version: string; publishedDate: string | null }> {
  const res = await fetch(RELEASE_REDIRECT_URL, { redirect: "manual" });
  const location = res.headers.get("location");
  if (!location) {
    throw new Error("No redirect from GitHub releases/latest");
  }
  // location = "https://github.com/yt-dlp/yt-dlp/releases/tag/2026.03.03"
  const tag = location.split("/tag/")[1];
  if (!tag) {
    throw new Error(`Could not parse version from redirect: ${location}`);
  }
  return { version: tag, publishedDate: null };
}

/** Get latest FFmpeg build date from atom feed (no API, no rate limit). */
async function fetchFfmpegLatest(): Promise<{ version: string; publishedDate: string | null }> {
  const res = await fetch(FFMPEG_ATOM_FEED_URL);
  if (!res.ok) {
    throw new Error(`Failed to fetch FFmpeg releases feed: HTTP ${res.status}`);
  }
  const xml = await res.text();
  // Extract first <updated> from the first <entry>
  const entryMatch = xml.match(/<entry>[\s\S]*?<updated>([^<]+)<\/updated>/);
  const updatedDate = entryMatch?.[1] ?? null;
  // Extract tag from first entry's link
  const linkMatch = xml.match(/<entry>[\s\S]*?<link[^>]*href="[^"]*\/tag\/([^"]+)"/);
  const tag = linkMatch?.[1] ?? "latest";

  return { version: tag, publishedDate: updatedDate };
}

export async function checkUpdate(binary: BinaryName): Promise<BinaryUpdateInfo> {
  const info = await getBinaryInfo(binary);
  try {
    if (info.version === null) {
      const result: BinaryUpdateInfo = {
        name: binary,
        current: null,
        latest: null,
        updateAvailable: false,
        error: `${binary} not found or failed to get version`,
      };
      state[binary].lastCheck = new Date().toISOString();
      state[binary].lastCheckResult = result;
      return result;
    }

    const release = await fetchLatestRelease(binary);
    let result: BinaryUpdateInfo;

    if (binary === "ffmpeg") {
      const installedDate = extractFfmpegBuildDate(info.version);
      const publishedDate = release.publishedDate
        ? release.publishedDate.slice(0, 10).replace(/-/g, "")
        : null;

      const displayVersion = publishedDate ? `build ${publishedDate}` : release.version;
      const updateAvailable =
        installedDate !== null && publishedDate !== null && publishedDate > installedDate;

      result = {
        name: binary,
        current: info.version,
        latest: displayVersion,
        updateAvailable,
      };
    } else {
      const updateAvailable = release.version !== info.version;
      result = {
        name: binary,
        current: info.version,
        latest: release.version,
        updateAvailable,
      };
    }

    state[binary].lastCheck = new Date().toISOString();
    state[binary].lastCheckResult = result;
    return result;
  } catch (err) {
    const result: BinaryUpdateInfo = {
      name: binary,
      current: info.version,
      latest: null,
      updateAvailable: false,
      error: err instanceof Error ? err.message : "Failed to check updates",
    };
    state[binary].lastCheck = new Date().toISOString();
    state[binary].lastCheckResult = result;
    return result;
  }
}

// --- Update binaries ---

export type ProgressCallback = (payload: BinaryUpdateProgress) => void;

/** Cancel a running update. Returns true if an update was cancelled. */
export function cancelUpdate(): boolean {
  for (const binary of ["yt-dlp", "ffmpeg"] as const) {
    if (state[binary].updating && state[binary].abortController) {
      state[binary].abortController.abort();
      return true;
    }
  }
  return false;
}

export async function updateBinary(
  binary: BinaryName,
  onProgress: ProgressCallback,
): Promise<void> {
  if (state[binary].updating) {
    throw new Error(`Already updating ${binary}`);
  }

  const ac = new AbortController();
  state[binary].updating = true;
  state[binary].lastUpdateStep = "stopping";
  state[binary].lastUpdateError = null;
  state[binary].abortController = ac;

  // Auto-timeout
  const timeout = setTimeout(() => {
    ac.abort();
  }, UPDATE_TIMEOUT_MS);

  function emit(step: BinaryUpdateStep, extra?: Partial<BinaryUpdateProgress>): void {
    state[binary].lastUpdateStep = step;
    onProgress({ binary, step, ...extra });
  }

  function checkAborted(): void {
    if (ac.signal.aborted) {
      throw new Error("Update cancelled");
    }
  }

  try {
    emit("stopping");
    checkAborted();
    const oldInfo = await getBinaryInfo(binary);

    emit("downloading");
    checkAborted();

    if (binary === "yt-dlp") {
      await updateYtDlpSelfUpdate(emit, ac.signal);
    } else {
      await updateFfmpegDownload(emit, ac.signal);
    }

    checkAborted();
    const newInfo = await getBinaryInfo(binary);
    emit("done", { oldVersion: oldInfo.version, newVersion: newInfo.version ?? "unknown" });

    // Clear cached check result
    state[binary].lastCheckResult = null;
  } catch (err) {
    const message = err instanceof Error ? err.message : "Update failed";
    state[binary].lastUpdateError = message;
    emit("error", { error: message });
  } finally {
    clearTimeout(timeout);
    state[binary].updating = false;
    state[binary].abortController = null;
  }
}

// --- yt-dlp: self-update via `yt-dlp -U` ---

async function updateYtDlpSelfUpdate(
  emit: (step: BinaryUpdateStep, extra?: Partial<BinaryUpdateProgress>) => void,
  signal: AbortSignal,
): Promise<void> {
  const path = getBinaryPath("yt-dlp");
  const { stdout, stderr, exitCode } = await runCommand([path, "-U"]);
  const output = `${stdout}\n${stderr}`;

  console.log("[binary-manager] yt-dlp -U output:", output);

  if (signal.aborted) throw new Error("Update cancelled");

  if (exitCode !== 0) {
    throw new Error(`yt-dlp -U failed (exit ${exitCode}): ${output.trim()}`);
  }

  emit("verifying");
  const { stdout: versionOut } = await runCommand([path, "--version"]);
  const newVersion = parseYtDlpVersion(versionOut);
  if (!newVersion) {
    throw new Error("yt-dlp version check failed after update");
  }
}

// --- FFmpeg: download from GitHub ---

async function updateFfmpegDownload(
  emit: (step: BinaryUpdateStep, extra?: Partial<BinaryUpdateProgress>) => void,
  signal: AbortSignal,
): Promise<void> {
  const arch = await detectArch();
  const binaryPath = getBinaryPath("ffmpeg");
  const downloadUrl = DOWNLOAD_URLS.ffmpeg[arch];
  const tmpArchive = "/tmp/ffmpeg-update.tar.xz";
  const tmpExtract = "/tmp/ffmpeg-update-extract";

  try {
    const res = await fetch(downloadUrl, { redirect: "follow", signal });
    if (!res.ok) throw new Error(`Download failed: HTTP ${res.status}`);
    if (!res.body) throw new Error("Download returned empty body");

    // Stream to disk with progress — the archive is ~115MB
    const totalBytes = Number(res.headers.get("content-length") ?? 0);
    const file = Bun.file(tmpArchive);
    const writer = file.writer();
    const reader = res.body.getReader();
    let downloadedBytes = 0;
    let lastProgressPct = -1;

    while (true) {
      if (signal.aborted) throw new Error("Update cancelled");
      const { done, value } = await reader.read();
      if (done) break;
      writer.write(value);
      downloadedBytes += value.byteLength;

      if (totalBytes > 0) {
        const pct = Math.floor((downloadedBytes / totalBytes) * 100);
        if (pct !== lastProgressPct && pct % 10 === 0) {
          lastProgressPct = pct;
          const mb = (downloadedBytes / 1_048_576).toFixed(0);
          const totalMb = (totalBytes / 1_048_576).toFixed(0);
          emit("downloading", { detail: `${mb}/${totalMb} MB (${pct}%)` });
        }
      }
    }
    await writer.end();

    emit("extracting");

    const mkdirProc = Bun.spawn(["mkdir", "-p", tmpExtract], { stdout: "pipe", stderr: "pipe" });
    await mkdirProc.exited;

    const extractProc = Bun.spawn(
      ["tar", "-xJf", tmpArchive, "-C", tmpExtract, "--strip-components=1"],
      { stdout: "pipe", stderr: "pipe" },
    );
    const extractExit = await extractProc.exited;
    if (extractExit !== 0) {
      throw new Error("Failed to extract FFmpeg archive");
    }

    emit("verifying");

    const extractedFfmpeg = `${tmpExtract}/bin/ffmpeg`;
    const extractedFfprobe = `${tmpExtract}/bin/ffprobe`;

    const { stdout } = await runCommand([extractedFfmpeg, "-version"]);
    const newVersion = parseFfmpegVersion(stdout);
    if (!newVersion) {
      throw new Error("Downloaded FFmpeg failed version check");
    }

    const ffmpegDir = binaryPath.substring(0, binaryPath.lastIndexOf("/"));
    const ffprobePath = `${ffmpegDir}/ffprobe`;

    const installFfmpeg = Bun.spawn(["install", "-m", "0755", extractedFfmpeg, binaryPath], {
      stdout: "pipe",
      stderr: "pipe",
    });
    if ((await installFfmpeg.exited) !== 0) {
      throw new Error("Failed to install ffmpeg binary");
    }

    const installFfprobe = Bun.spawn(["install", "-m", "0755", extractedFfprobe, ffprobePath], {
      stdout: "pipe",
      stderr: "pipe",
    });
    if ((await installFfprobe.exited) !== 0) {
      throw new Error("Failed to install ffprobe binary");
    }
  } finally {
    const cleanProc = Bun.spawn(["rm", "-rf", tmpArchive, tmpExtract], {
      stdout: "pipe",
      stderr: "pipe",
    });
    await cleanProc.exited;
  }
}
