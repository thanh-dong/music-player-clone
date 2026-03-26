import { YT_DLP_TIMEOUT_MS } from "@music-player/shared";
import { getCookiesFilePath } from "./cookie-manager.js";

const YT_DLP_BIN = process.env.YT_DLP_PATH || Bun.which("yt-dlp") || "yt-dlp";

/** Result from yt-dlp audio URL extraction */
export interface YtDlpExtractResult {
  url: string;
  format: string;
}

/**
 * Extract a direct audio stream URL from YouTube using yt-dlp.
 * Tries multiple format selectors with fallback chain.
 */
interface ExtractOptions {
  skipCookies?: boolean;
}

export async function extractAudioUrl(
  youtubeId: string,
  options?: ExtractOptions,
): Promise<YtDlpExtractResult> {
  const videoUrl = `https://www.youtube.com/watch?v=${youtubeId}`;
  const formatChain = [
    "bestaudio[acodec=opus]/bestaudio[acodec^=mp4a]/bestaudio",
    "bestaudio/best", // Fallback: some videos (music label content) have no audio-only streams
  ];
  let lastError: Error | undefined;

  for (const format of formatChain) {
    try {
      const url = await runYtDlp(videoUrl, format, options);
      return { url, format };
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));
    }
  }

  throw lastError ?? new Error("No audio-only stream URL available");
}

export interface YtDlpVideoExtractResult {
  videoUrl: string;
  audioUrl: string;
}

/**
 * Extract direct video + audio stream URLs from YouTube using yt-dlp.
 * Returns two separate CDN URLs: one for video-only, one for audio-only.
 * Quality is capped at 1080p.
 */
export async function extractVideoUrls(
  youtubeId: string,
  options?: ExtractOptions,
): Promise<YtDlpVideoExtractResult> {
  const videoUrl = `https://www.youtube.com/watch?v=${youtubeId}`;
  // bestvideo[height<=1080]+bestaudio yields two lines from --get-url
  const format = "bestvideo[height<=1080]+bestaudio/bestvideo[height<=1080]+bestaudio[ext=m4a]";

  const cookiesPath = !options?.skipCookies ? getCookiesFilePath() : null;

  const proc = Bun.spawn(
    [
      YT_DLP_BIN,
      "--get-url",
      "--no-playlist",
      "--no-warnings",
      "--no-check-formats",
      "--no-check-certificate",
      "--force-ipv4",
      "--ignore-config",
      "--js-runtimes",
      "node",
      "--socket-timeout",
      "10",
      ...(cookiesPath ? ["--cookies", cookiesPath] : []),
      "-f",
      format,
      videoUrl,
    ],
    { stdout: "pipe", stderr: "pipe" },
  );

  const timeoutId = setTimeout(() => proc.kill(), YT_DLP_TIMEOUT_MS);

  try {
    const text = await new Response(proc.stdout).text();
    clearTimeout(timeoutId);
    const lines = text
      .trim()
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);

    if (lines.length < 2) {
      const exitCode = await proc.exited;
      const stderr = await new Response(proc.stderr).text();
      throw new Error(
        `yt-dlp returned ${lines.length} URL(s), expected 2 (exit ${exitCode}): ${stderr.trim()}`,
      );
    }

    console.log(`[yt-dlp] pid=${proc.pid} got video+audio URLs for ${youtubeId}`);
    return { videoUrl: lines[0], audioUrl: lines[1] };
  } catch (error) {
    clearTimeout(timeoutId);
    throw error;
  }
}

async function runYtDlp(
  videoUrl: string,
  format: string | null,
  options?: ExtractOptions,
): Promise<string> {
  const args = [
    "--get-url",
    "--no-playlist",
    "--no-warnings",
    "--no-check-formats",
    "--no-check-certificate",
    "--force-ipv4",
    "--ignore-config",
    "--js-runtimes",
    "node",
    "--socket-timeout",
    "10",
  ];

  if (!options?.skipCookies) {
    const cookiesPath = getCookiesFilePath();
    if (cookiesPath) {
      args.push("--cookies", cookiesPath);
    }
  }

  if (format) {
    args.push("-f", format);
  }

  args.push(videoUrl);

  const proc = Bun.spawn([YT_DLP_BIN, ...args], {
    stdout: "pipe",
    stderr: "pipe",
  });

  const usingCookies = args.includes("--cookies");
  console.log(
    `[yt-dlp] Spawned pid=${proc.pid} for ${videoUrl} (${usingCookies ? "cookies" : "no cookies"})`,
  );

  const timeoutId = setTimeout(() => {
    console.log(`[yt-dlp] Timeout (${YT_DLP_TIMEOUT_MS}ms) killing pid=${proc.pid}`);
    proc.kill();
  }, YT_DLP_TIMEOUT_MS);

  try {
    // Read the URL from the first stdout line — don't wait for process exit.
    // yt-dlp --get-url prints the URL and exits on its own; there's no
    // reason to block on proc.exited once we have the data we need.
    const url = await readFirstLine(proc.stdout);
    clearTimeout(timeoutId);

    if (!url) {
      // If stdout closed with no data, the process likely failed.
      const exitCode = await proc.exited;
      const stderr = await new Response(proc.stderr).text();
      console.log(`[yt-dlp] pid=${proc.pid} exited code=${exitCode} (no URL)`);
      throw new Error(`yt-dlp failed (exit ${exitCode}): ${stderr.trim()}`);
    }

    console.log(`[yt-dlp] pid=${proc.pid} got URL, proceeding`);

    // Drain remaining output in the background so the process can exit cleanly
    drainInBackground(proc);

    return url;
  } catch (error) {
    clearTimeout(timeoutId);
    throw error;
  }
}

/** Read the first non-empty line from a ReadableStream without consuming all of it. */
async function readFirstLine(stream: ReadableStream<Uint8Array>): Promise<string> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const newlineIdx = buffer.indexOf("\n");
      if (newlineIdx !== -1) {
        return buffer.slice(0, newlineIdx).trim();
      }
    }
    // No newline found but we have data — use whatever we got
    return buffer.trim();
  } finally {
    reader.releaseLock();
  }
}

/** Drain stderr in the background so the pipe doesn't block, then log exit. */
function drainInBackground(proc: ReturnType<typeof Bun.spawn>): void {
  if (!(proc.stderr instanceof ReadableStream)) {
    return;
  }

  new Response(proc.stderr)
    .text()
    .then(() => proc.exited)
    .then((code) => console.log(`[yt-dlp] pid=${proc.pid} exited code=${code}`))
    .catch(() => {});
}
