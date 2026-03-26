import { beforeEach, describe, expect, it } from "bun:test";
import { VIDEO_PREBUFFER_SEGMENT_COUNT } from "@music-player/shared";

const {
  pushInitSegment,
  pushMediaSegment,
  getVideoBuffer,
  isVideoPrebufferReady,
  resetVideoBuffer,
} = await import("./video-clients.js");

describe("video-clients", () => {
  beforeEach(() => {
    resetVideoBuffer();
  });

  describe("pushInitSegment", () => {
    it("stores init segment and updates totalBytes", () => {
      const initData = new Uint8Array(128);

      pushInitSegment(initData);

      const buf = getVideoBuffer();
      expect(buf.initSegment).toBe(initData);
      expect(buf.totalBytes).toBe(128);
    });
  });

  describe("pushMediaSegment", () => {
    it("stores media segments with sequential index", () => {
      const seg1 = new Uint8Array(64);
      const seg2 = new Uint8Array(96);

      pushMediaSegment(seg1);
      pushMediaSegment(seg2);

      const buf = getVideoBuffer();
      expect(buf.segments).toHaveLength(2);
      expect(buf.segments[0]).toBe(seg1);
      expect(buf.segments[1]).toBe(seg2);
      expect(buf.totalBytes).toBe(64 + 96);
      expect(buf.segmentIndex).toBe(2);
    });

    it("returns prebufferReady once threshold is met (exactly once)", () => {
      // Push segments up to one less than the threshold
      for (let i = 0; i < VIDEO_PREBUFFER_SEGMENT_COUNT - 1; i++) {
        const result = pushMediaSegment(new Uint8Array(32));
        expect(result.prebufferReady).toBe(false);
      }

      expect(isVideoPrebufferReady()).toBe(false);

      // The segment that hits the threshold should fire once
      const triggerResult = pushMediaSegment(new Uint8Array(32));
      expect(triggerResult.prebufferReady).toBe(true);
      expect(isVideoPrebufferReady()).toBe(true);

      // Subsequent segments should NOT fire again
      const afterResult = pushMediaSegment(new Uint8Array(32));
      expect(afterResult.prebufferReady).toBe(false);
      expect(isVideoPrebufferReady()).toBe(true);
    });

    it("drops segment and returns prebufferReady false when buffer limit exceeded", () => {
      // Push an init segment that nearly fills the buffer
      const largeInit = new Uint8Array(200 * 1024 * 1024 - 10);
      pushInitSegment(largeInit);

      // This segment would exceed the limit
      const result = pushMediaSegment(new Uint8Array(64));
      expect(result.prebufferReady).toBe(false);

      const buf = getVideoBuffer();
      expect(buf.segments).toHaveLength(0);
    });
  });

  describe("resetVideoBuffer", () => {
    it("clears all state", () => {
      pushInitSegment(new Uint8Array(128));
      pushMediaSegment(new Uint8Array(64));
      pushMediaSegment(new Uint8Array(64));
      pushMediaSegment(new Uint8Array(64));

      resetVideoBuffer();

      const buf = getVideoBuffer();
      expect(buf.initSegment).toBeNull();
      expect(buf.segments).toHaveLength(0);
      expect(buf.totalBytes).toBe(0);
      expect(buf.prebufferDone).toBe(false);
      expect(buf.segmentIndex).toBe(0);
      expect(isVideoPrebufferReady()).toBe(false);
    });
  });
});
