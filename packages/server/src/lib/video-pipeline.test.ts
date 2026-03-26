import { describe, expect, it } from "bun:test";
import {
  buildFfmpegArgs,
  getFfmpegCodecArgs,
  getFfmpegInputArgs,
  getYtDlpAttempts,
  PreferredCodecUnavailableError,
  parseDirectStreamUrls,
} from "./video-pipeline.js";

describe("video-pipeline helpers", () => {
  it("prefers H.264/AAC first, then falls back to broader copy-only sources", () => {
    const attempts = getYtDlpAttempts("https://www.youtube.com/watch?v=test1234567");

    expect(attempts).toHaveLength(2);
    expect(attempts[0]?.args).toContain(
      "bestvideo[height<=1080][vcodec^=avc1][ext=mp4]+bestaudio[acodec^=mp4a][ext=m4a]/best[height<=1080][vcodec^=avc1][acodec^=mp4a][ext=mp4]",
    );
    expect(attempts[1]?.args).toContain(
      "bestvideo[height<=1080][vcodec^=vp9]+bestaudio[acodec^=opus]/bestvideo[height<=1080][vcodec^=vp9]+bestaudio/best[height<=1080]",
    );
  });

  it("parses separate video and audio urls", () => {
    const parsed = parseDirectStreamUrls(
      "https://video.example.com/v\nhttps://audio.example.com/a\n",
      "",
      0,
    );

    expect(parsed).toEqual({
      videoUrl: "https://video.example.com/v",
      audioUrl: "https://audio.example.com/a",
      separateInputs: true,
    });
  });

  it("accepts a single combined media url as fallback", () => {
    const parsed = parseDirectStreamUrls("https://combined.example.com/av\n", "", 0);

    expect(parsed).toEqual({
      videoUrl: "https://combined.example.com/av",
      audioUrl: "https://combined.example.com/av",
      separateInputs: false,
    });
  });

  it("maps combined media to one ffmpeg input", () => {
    const args = getFfmpegInputArgs({
      videoUrl: "https://combined.example.com/av",
      audioUrl: "https://combined.example.com/av",
      separateInputs: false,
    });

    expect(args).toEqual([
      "-reconnect",
      "1",
      "-reconnect_streamed",
      "1",
      "-reconnect_on_network_error",
      "1",
      "-reconnect_delay_max",
      "5",
      "-i",
      "https://combined.example.com/av",
      "-map",
      "0:v:0",
      "-map",
      "0:a:0",
    ]);
  });

  it("always copies video and audio for accepted karaoke sources", () => {
    expect(getFfmpegCodecArgs()).toEqual(["-c:v", "copy", "-c:a", "copy"]);
  });

  it("surfaces a clear error when preferred codecs are unavailable", () => {
    const error = new PreferredCodecUnavailableError();

    expect(error.name).toBe("PreferredCodecUnavailableError");
    expect(error.message).toContain("copy-friendly");
  });
});

describe("buildFfmpegArgs", () => {
  const streams = {
    videoUrl: "https://cdn.example.com/v",
    audioUrl: "https://cdn.example.com/a",
    separateInputs: true as const,
  };

  it("omits -ss when seekSeconds is 0", () => {
    const args = buildFfmpegArgs(streams, "avc1", 0);
    expect(args.includes("-ss")).toBe(false);
    expect(args[0]).toBe("-hide_banner");
  });

  it("inserts -ss before input args when seekSeconds > 0", () => {
    const args = buildFfmpegArgs(streams, "avc1", 120);
    const ssIdx = args.indexOf("-ss");
    const iIdx = args.indexOf("-i");
    expect(ssIdx).toBeGreaterThan(-1);
    expect(args[ssIdx + 1]).toBe("120");
    expect(ssIdx).toBeLessThan(iIdx);
  });

  it("includes aac_adtstoasc bsf for avc1 codec family", () => {
    const args = buildFfmpegArgs(streams, "avc1", 0);
    expect(args).toContain("aac_adtstoasc");
  });

  it("excludes aac bsf for vp9 codec family", () => {
    const args = buildFfmpegArgs(streams, "vp9", 0);
    expect(args).not.toContain("aac_adtstoasc");
  });
});
