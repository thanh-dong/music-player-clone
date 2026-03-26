import { getCookiesFilePath } from "./cookie-manager.js";

const FFMPEG_BIN = process.env.FFMPEG_PATH || Bun.which("ffmpeg") || "ffmpeg";
const YT_DLP_BIN = process.env.YT_DLP_PATH || Bun.which("yt-dlp") || "yt-dlp";

export type VideoCodecFamily = "avc1" | "vp9";

export interface DirectStreamUrls {
  videoUrl: string;
  audioUrl: string;
  separateInputs: boolean;
}

export interface YtDlpAttempt {
  args: string[];
  description: string;
}

export class PreferredCodecUnavailableError extends Error {
  constructor(message = "No copy-friendly karaoke stream is available for this video") {
    super(message);
    this.name = "PreferredCodecUnavailableError";
  }
}

function getBaseArgs(cookiesPath: string | null): string[] {
  return [
    "--get-url",
    "--no-playlist",
    "--no-warnings",
    "--no-check-certificate",
    "--no-check-formats",
    "--force-ipv4",
    "--ignore-config",
    "--js-runtimes",
    "node",
    "--socket-timeout",
    "10",
    ...(cookiesPath ? ["--cookies", cookiesPath] : []),
  ];
}

export function getYtDlpAttempts(
  videoPageUrl: string,
  cookiesPath: string | null = null,
): YtDlpAttempt[] {
  const avc1Format =
    "bestvideo[height<=1080][vcodec^=avc1][ext=mp4]+bestaudio[acodec^=mp4a][ext=m4a]/best[height<=1080][vcodec^=avc1][acodec^=mp4a][ext=mp4]";
  const vp9Format =
    "bestvideo[height<=1080][vcodec^=vp9]+bestaudio[acodec^=opus]/bestvideo[height<=1080][vcodec^=vp9]+bestaudio/best[height<=1080]";
  const base = getBaseArgs(cookiesPath);

  return [
    {
      description: "preferred avc1/mp4a",
      args: [...base, "-f", avc1Format, videoPageUrl],
    },
    {
      description: "fallback vp9/opus",
      args: [...base, "-f", vp9Format, videoPageUrl],
    },
  ];
}

export function parseDirectStreamUrls(
  stdoutText: string,
  stderrText: string,
  exitCode: number,
): DirectStreamUrls {
  const lines = stdoutText
    .trim()
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length >= 2) {
    const [videoUrl, audioUrl] = lines;
    return { videoUrl, audioUrl, separateInputs: true };
  }

  if (lines.length === 1) {
    const [combinedUrl] = lines;
    return { videoUrl: combinedUrl, audioUrl: combinedUrl, separateInputs: false };
  }

  throw new Error(
    `yt-dlp returned ${lines.length} URL(s), expected 1 or 2 (exit ${exitCode}): ${stderrText.trim()}`,
  );
}

export function getFfmpegInputArgs(streams: DirectStreamUrls): string[] {
  const commonReconnectArgs = [
    "-reconnect",
    "1",
    "-reconnect_streamed",
    "1",
    "-reconnect_on_network_error",
    "1",
    "-reconnect_delay_max",
    "5",
  ];

  if (streams.separateInputs) {
    return [
      ...commonReconnectArgs,
      "-i",
      streams.videoUrl,
      ...commonReconnectArgs,
      "-i",
      streams.audioUrl,
      "-map",
      "0:v:0",
      "-map",
      "1:a:0",
    ];
  }

  return [...commonReconnectArgs, "-i", streams.videoUrl, "-map", "0:v:0", "-map", "0:a:0"];
}

export function getFfmpegCodecArgs(): string[] {
  return ["-c:v", "copy", "-c:a", "copy"];
}

export async function extractDirectStreamUrls(videoPageUrl: string): Promise<{
  streams: DirectStreamUrls;
  codecFamily: VideoCodecFamily;
}> {
  let lastError: Error | null = null;
  const cookiesPath = getCookiesFilePath();

  const attempts = getYtDlpAttempts(videoPageUrl, cookiesPath);
  for (let i = 0; i < attempts.length; i++) {
    const attempt = attempts[i];
    const ytdlp = Bun.spawn([YT_DLP_BIN, ...attempt.args], {
      stdout: "pipe",
      stderr: "pipe",
    });

    const timeoutId = setTimeout(() => ytdlp.kill(), 30_000);

    const [stdoutText, stderrText] = await Promise.all([
      new Response(ytdlp.stdout as ReadableStream).text(),
      new Response(ytdlp.stderr as ReadableStream).text(),
    ]);
    clearTimeout(timeoutId);

    if (stderrText.trim()) {
      console.error(`[video-pipeline] yt-dlp stderr (${attempt.description}):`, stderrText.trim());
    }

    const exitCode = await ytdlp.exited;

    try {
      const streams = parseDirectStreamUrls(stdoutText, stderrText, exitCode);
      const codecFamily: VideoCodecFamily = i === 0 ? "avc1" : "vp9";
      return { streams, codecFamily };
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));
    }
  }

  throw new PreferredCodecUnavailableError(lastError?.message);
}

export async function ensurePreferredKaraokeSource(youtubeId: string): Promise<void> {
  const videoPageUrl = `https://www.youtube.com/watch?v=${youtubeId}`;
  await extractDirectStreamUrls(videoPageUrl);
}

export interface VideoPipeline {
  sessionId: string;
  stdout: ReadableStream<Uint8Array>;
  codecFamily: VideoCodecFamily;
  kill: () => void;
  exited: Promise<number>;
}

export function buildFfmpegArgs(
  streams: DirectStreamUrls,
  codecFamily: VideoCodecFamily,
  seekSeconds: number,
): string[] {
  return [
    "-hide_banner",
    "-loglevel",
    "warning",
    "-re",
    ...(seekSeconds > 0 ? ["-ss", String(seekSeconds)] : []),
    ...getFfmpegInputArgs(streams),
    ...getFfmpegCodecArgs(),
    ...(codecFamily === "avc1" ? ["-bsf:a", "aac_adtstoasc"] : []),
    "-f",
    "mp4",
    "-movflags",
    "frag_keyframe+empty_moov+default_base_moof",
    "pipe:1",
  ];
}

/**
 * Create an fMP4 video pipeline for a YouTube video.
 *
 * Architecture:
 *   1. yt-dlp --get-url prefers AVC/AAC CDN URLs, then falls back to broader copy-only sources.
 *      Fast: exits in ~3s after printing URLs — no ongoing process.
 *   2. ffmpeg muxes both streams into fragmented MP4 piped to stdout.
 *      -c:v copy / -c:a copy: no karaoke transcode fallback; only copy-friendly sources are accepted.
 *      -movflags frag_keyframe+empty_moov+default_base_moof: enables streaming fMP4 from the start.
 *      Clients consume the stdout ReadableStream directly via HTTP chunked transfer.
 */
export async function createVideoPipeline(
  youtubeId: string,
  prefetchedStreams?: { streams: DirectStreamUrls; codecFamily: VideoCodecFamily },
  seekSeconds = 0,
): Promise<VideoPipeline> {
  const sessionId = crypto.randomUUID().slice(0, 8);

  const { streams, codecFamily } =
    prefetchedStreams ??
    (await extractDirectStreamUrls(`https://www.youtube.com/watch?v=${youtubeId}`));
  console.log(`[video-pipeline] Got copy-friendly CDN URLs for ${youtubeId} (${codecFamily})`);

  const ffmpegArgs = buildFfmpegArgs(streams, codecFamily, seekSeconds);

  const ffmpeg = Bun.spawn([FFMPEG_BIN, ...ffmpegArgs], {
    stdout: "pipe",
    stderr: "pipe",
  });

  void new Response(ffmpeg.stderr as ReadableStream).text().then((text) => {
    if (text.trim()) console.error("[video-pipeline] FFmpeg stderr:", text.trim());
  });

  console.log(`[video-pipeline] FFmpeg pid=${ffmpeg.pid} for ${youtubeId}`);

  return {
    sessionId,
    stdout: ffmpeg.stdout as ReadableStream<Uint8Array>,
    codecFamily,
    kill: () => {
      try {
        ffmpeg.kill();
      } catch {
        // Already dead
      }
    },
    exited: ffmpeg.exited,
  };
}
