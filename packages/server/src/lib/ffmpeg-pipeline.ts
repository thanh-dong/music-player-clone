import { AUDIO_STREAM_BITRATE } from "@music-player/shared";
import type { Subprocess } from "bun";

const FFMPEG_BIN = process.env.FFMPEG_PATH || Bun.which("ffmpeg") || "ffmpeg";

export type NativeAudioFormat = "mp3";

const NATIVE_AUDIO_FORMAT: NativeAudioFormat = "mp3";
const NATIVE_AUDIO_MIME_TYPE = "audio/mpeg";

export interface FfmpegPipeline {
  /** The FFmpeg subprocess */
  process: Subprocess;
  /** Readable stream of stdout (Ogg Opus chunks) */
  stdout: ReadableStream<Uint8Array>;
  /** Browser-native stream format */
  format: NativeAudioFormat;
  /** Response content type for the stream */
  mimeType: string;
  /** Kill the FFmpeg process */
  kill: () => void;
  /** Whether the process has exited */
  exited: Promise<number>;
}

/**
 * Spawn an FFmpeg process that reads from a YouTube CDN stream URL
 * and outputs audio to stdout as fast as it can transcode.
 * The caller (streamAudioChunks) applies a lookahead throttle to
 * prevent unbounded buffering for long content.
 *
 * When `remainingSeconds` is provided, adds silence padding before the
 * loudnorm filter to prevent its look-ahead buffer from truncating the
 * audio tail, and caps total output duration to avoid extra silence.
 *
 * Based on Natashi's proven FFmpeg configuration for web playback.
 */
export function createFfmpegPipeline(
  streamUrl: string,
  seekSeconds = 0,
  remainingSeconds?: number,
): FfmpegPipeline {
  const bitrate = process.env.AUDIO_STREAM_BITRATE
    ? parseInt(process.env.AUDIO_STREAM_BITRATE, 10)
    : AUDIO_STREAM_BITRATE;

  const isRemoteUrl = streamUrl.startsWith("http");

  const args = [
    // Keep ffmpeg stderr minimal to avoid high Bun CPU from log draining
    "-hide_banner",
    "-loglevel",
    "error",
    "-nostats",
    // Reconnect/HTTP options only apply to remote URLs (not local files)
    ...(isRemoteUrl
      ? [
          "-reconnect",
          "1",
          "-reconnect_streamed",
          "1",
          "-reconnect_on_network_error",
          "1",
          "-reconnect_on_http_error",
          "4xx,5xx",
          "-reconnect_delay_max",
          "5",
          "-rw_timeout",
          "30000000",
          "-user_agent",
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
          "-referer",
          "https://www.youtube.com/",
        ]
      : []),
    // Input optimization: allow read-ahead buffering for CDN resilience
    // (removed -fflags nobuffer and -flags low_delay which disabled buffering)
    "-probesize",
    "128k",
    "-analyzeduration",
    "0",
    // Input
    ...(seekSeconds > 0 ? ["-ss", seekSeconds.toFixed(3)] : []),
    "-i",
    streamUrl,
    // Select only the first audio stream from input.
    "-map",
    "0:a:0",
    // Audio processing: keep a stable 48kHz clock and smooth tiny timestamp
    // discontinuities from remote inputs to reduce clicks/pops.
    // apad pads silence after the real audio so loudnorm's look-ahead buffer
    // can fully flush without truncating the song's tail. Applied unconditionally
    // because duration_seconds may be NULL (no YouTube API key).
    // When remainingSeconds is known, -t caps output so the padding doesn't play.
    "-af",
    "apad=pad_dur=20,loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000:async=1:first_pts=0",
    "-ar",
    "48000",
    "-ac",
    "2",
    // Browser-native MP3 encoding.
    // Native <audio> playback is smoother than custom Ogg/Opus decode+schedule.
    "-c:a",
    "libmp3lame",
    "-b:a",
    String(bitrate),
    "-compression_level",
    "2",
    // Output format: MP3 stream for native browser playback.
    "-f",
    "mp3",
    "-flush_packets",
    "1",
    // Cap output duration so apad silence doesn't play past the real song end.
    // Allow 3s grace for codec flush / slight duration mismatches.
    ...(remainingSeconds != null && remainingSeconds > 0
      ? ["-t", String(remainingSeconds + 3)]
      : []),
    // No video
    "-vn",
    // Output to stdout
    "pipe:1",
  ];

  const captureStderr = process.env.FFMPEG_DEBUG_STDERR === "1";

  const proc = Bun.spawn([FFMPEG_BIN, ...args], {
    stdout: "pipe",
    stderr: captureStderr ? "pipe" : "ignore",
  });

  // Optional stderr capture for debugging only.
  // Default is ignore to avoid Bun CPU spikes when ffmpeg emits noisy logs.
  if (captureStderr) {
    void drainStderr(proc);
  }

  return {
    process: proc,
    stdout: proc.stdout as ReadableStream<Uint8Array>,
    format: NATIVE_AUDIO_FORMAT,
    mimeType: NATIVE_AUDIO_MIME_TYPE,
    kill: () => {
      try {
        proc.kill();
      } catch {
        // Process may already be dead
      }
    },
    exited: proc.exited,
  };
}

async function drainStderr(proc: Subprocess): Promise<void> {
  try {
    const stderrStream = proc.stderr;
    if (!stderrStream || typeof stderrStream === "number") return;
    const stderr = await new Response(stderrStream).text();
    if (
      stderr.includes("403") ||
      stderr.includes("Server returned 4") ||
      stderr.includes("HTTP error")
    ) {
      // Extract only the error lines, not the full ffmpeg version banner
      const errorLines = stderr
        .split("\n")
        .filter(
          (line) =>
            line.includes("403") ||
            line.includes("Server returned 4") ||
            line.includes("HTTP error") ||
            line.includes("reconnect"),
        )
        .join("\n");
      if (errorLines) {
        console.error("[ffmpeg] HTTP error detected in stderr:", errorLines.slice(0, 500));
      }
    }
  } catch {
    // Ignore stderr read errors
  }
}
