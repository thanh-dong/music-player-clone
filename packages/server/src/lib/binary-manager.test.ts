import { describe, expect, it } from "bun:test";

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

  describe("extractFfmpegBuildDate", () => {
    it("extracts YYYYMMDD from standard build version", async () => {
      const { extractFfmpegBuildDate } = await import("./binary-manager.js");
      expect(extractFfmpegBuildDate("N-123273-gc1263a3dd9-20260308")).toBe("20260308");
    });

    it("extracts date from shorter version", async () => {
      const { extractFfmpegBuildDate } = await import("./binary-manager.js");
      expect(extractFfmpegBuildDate("N-118134-g4d20b5562a-20250109")).toBe("20250109");
    });

    it("returns null for version without date suffix", async () => {
      const { extractFfmpegBuildDate } = await import("./binary-manager.js");
      expect(extractFfmpegBuildDate("7.1")).toBeNull();
    });
  });

  describe("getBinaryState", () => {
    it("returns initial state for yt-dlp", async () => {
      const { getBinaryState } = await import("./binary-manager.js");
      const s = getBinaryState("yt-dlp");
      expect(s.updating).toBe(false);
      expect(s.lastCheck).toBeNull();
      expect(s.lastUpdateStep).toBeNull();
    });
  });

  describe("isAnyUpdateRunning", () => {
    it("returns null when no update is running", async () => {
      const { isAnyUpdateRunning } = await import("./binary-manager.js");
      expect(isAnyUpdateRunning()).toBeNull();
    });
  });
});
