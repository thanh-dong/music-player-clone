import type { VoiceAnnouncement } from "@music-player/shared";
import {
  SocketEvent,
  VOICE_BOT_CROSSFADE_START_VOLUME,
  VOICE_BOT_DEFAULT_VOLUME,
} from "@music-player/shared";
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Use vi.hoisted so these are available when the hoisted vi.mock runs
const { onHandlers, mockSocket } = vi.hoisted(() => {
  const onHandlers = new Map<string, Set<(...args: unknown[]) => void>>();
  const mockSocket = {
    on: vi.fn((event: string, handler: (...args: unknown[]) => void) => {
      if (!onHandlers.has(event)) onHandlers.set(event, new Set());
      onHandlers.get(event)?.add(handler);
    }),
    off: vi.fn(),
  };
  return { onHandlers, mockSocket };
});

vi.mock("../lib/socket.js", () => ({ socket: mockSocket }));

const mockAudioInstance = vi.hoisted(() => ({
  play: vi.fn().mockResolvedValue(undefined),
  pause: vi.fn(),
  volume: 1,
  src: "",
  onended: null as (() => void) | null,
  onerror: null as (() => void) | null,
}));

vi.stubGlobal(
  "Audio",
  vi.fn(function MockAudio(src?: string) {
    if (src) mockAudioInstance.src = src;
    return mockAudioInstance;
  }),
);

import { useVoiceBot } from "./useVoiceBot.js";

function emitSocketEvent(event: string, ...args: unknown[]): void {
  const handlers = onHandlers.get(event);
  if (handlers) {
    for (const handler of handlers) {
      handler(...args);
    }
  }
}

function createAnnouncement(overrides?: Partial<VoiceAnnouncement>): VoiceAnnouncement {
  return {
    audioData: "dGVzdA==",
    duration: 5,
    songTitle: "Test Song",
    addedBy: "user1",
    templateId: "intro-1",
    introductionText: "Here comes a great song!",
    ...overrides,
  };
}

beforeEach(() => {
  onHandlers.clear();
  mockSocket.on.mockClear();
  mockSocket.off.mockClear();
  mockAudioInstance.play.mockClear();
  mockAudioInstance.pause.mockClear();
  mockAudioInstance.onended = null;
  mockAudioInstance.onerror = null;
  mockAudioInstance.src = "";
  mockAudioInstance.volume = 1;
});

describe("useVoiceBot", () => {
  describe("initial state", () => {
    it("returns default values", () => {
      const { result } = renderHook(() => useVoiceBot());

      expect(result.current.isPlaying).toBe(false);
      expect(result.current.isEnabled).toBe(false);
      expect(result.current.volume).toBe(VOICE_BOT_DEFAULT_VOLUME);
    });
  });

  describe("socket subscriptions", () => {
    it("subscribes to all 4 voice bot socket events on mount", () => {
      renderHook(() => useVoiceBot());

      const subscribedEvents = [...onHandlers.keys()];
      expect(subscribedEvents).toContain(SocketEvent.VOICE_ANNOUNCEMENT);
      expect(subscribedEvents).toContain(SocketEvent.VOICE_BOT_STATUS);
      expect(subscribedEvents).toContain(SocketEvent.VOICE_BOT_VOLUME);
      expect(subscribedEvents).toContain(SocketEvent.VOICE_BOT_DISABLED);
    });

    it("unsubscribes from all events on unmount", () => {
      mockSocket.on.mockClear();
      mockSocket.off.mockClear();

      const { unmount } = renderHook(() => useVoiceBot());

      const onCallCount = mockSocket.on.mock.calls.length;
      expect(onCallCount).toBeGreaterThan(0);

      unmount();

      const offEvents = mockSocket.off.mock.calls.map((c: unknown[]) => c[0]);
      const onEvents = mockSocket.on.mock.calls.map((c: unknown[]) => c[0]);
      expect(offEvents.sort()).toEqual(onEvents.sort());
    });
  });

  describe("voice bot status event", () => {
    it("updates isEnabled when VOICE_BOT_STATUS event received", () => {
      const { result } = renderHook(() => useVoiceBot());

      expect(result.current.isEnabled).toBe(false);

      act(() => {
        emitSocketEvent(SocketEvent.VOICE_BOT_STATUS, {
          enabled: true,
          volume: 1.0,
        });
      });

      expect(result.current.isEnabled).toBe(true);
    });

    it("updates volume when VOICE_BOT_VOLUME event received", () => {
      const { result } = renderHook(() => useVoiceBot());

      expect(result.current.volume).toBe(VOICE_BOT_DEFAULT_VOLUME);

      act(() => {
        emitSocketEvent(SocketEvent.VOICE_BOT_VOLUME, { volume: 0.7 });
      });

      expect(result.current.volume).toBe(0.7);
    });
  });

  describe("voice bot disabled event", () => {
    it("sets isEnabled to false when VOICE_BOT_DISABLED received", () => {
      const { result } = renderHook(() => useVoiceBot());

      // First enable it
      act(() => {
        emitSocketEvent(SocketEvent.VOICE_BOT_STATUS, {
          enabled: true,
          volume: 1.0,
        });
      });
      expect(result.current.isEnabled).toBe(true);

      // Then disable via the disabled event
      act(() => {
        emitSocketEvent(SocketEvent.VOICE_BOT_DISABLED);
      });

      expect(result.current.isEnabled).toBe(false);
    });
  });

  describe("announcement playback", () => {
    it("playAnnouncement sets isPlaying to true", async () => {
      const { result } = renderHook(() => useVoiceBot());

      await act(async () => {
        result.current.playAnnouncement(createAnnouncement());
      });

      expect(result.current.isPlaying).toBe(true);
      expect(mockAudioInstance.play).toHaveBeenCalled();
    });

    it("stopAnnouncement sets isPlaying to false and cleans up audio", async () => {
      const { result } = renderHook(() => useVoiceBot());

      await act(async () => {
        result.current.playAnnouncement(createAnnouncement());
      });

      expect(result.current.isPlaying).toBe(true);

      act(() => {
        result.current.stopAnnouncement();
      });

      expect(result.current.isPlaying).toBe(false);
      expect(mockAudioInstance.pause).toHaveBeenCalled();
    });

    it("calls setMusicVolume with reduced volume during announcement", async () => {
      const setMusicVolume = vi.fn();
      const musicVolume = 0.8;

      const { result } = renderHook(() => useVoiceBot({ setMusicVolume, musicVolume }));

      await act(async () => {
        result.current.playAnnouncement(createAnnouncement());
      });

      expect(setMusicVolume).toHaveBeenCalledWith(VOICE_BOT_CROSSFADE_START_VOLUME * musicVolume);
    });

    it("restores music volume when announcement ends via onended", async () => {
      const setMusicVolume = vi.fn();
      const musicVolume = 0.8;

      const { result } = renderHook(() => useVoiceBot({ setMusicVolume, musicVolume }));

      await act(async () => {
        result.current.playAnnouncement(createAnnouncement());
      });

      setMusicVolume.mockClear();

      // Simulate audio ending
      act(() => {
        mockAudioInstance.onended?.();
      });

      expect(result.current.isPlaying).toBe(false);
      expect(setMusicVolume).toHaveBeenCalledWith(musicVolume);
    });
  });

  describe("socket announcement event", () => {
    it("plays announcement when VOICE_ANNOUNCEMENT socket event received", async () => {
      renderHook(() => useVoiceBot());

      const announcement = createAnnouncement();

      await act(async () => {
        emitSocketEvent(SocketEvent.VOICE_ANNOUNCEMENT, announcement);
      });

      expect(mockAudioInstance.play).toHaveBeenCalled();
      expect(mockAudioInstance.src).toBe(`data:audio/mp3;base64,${announcement.audioData}`);
    });
  });
});
