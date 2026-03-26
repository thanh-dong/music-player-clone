import type { NowPlaying } from "@music-player/shared";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";
import { NowPlayingProvider, useNowPlaying } from "./NowPlayingContext.js";

function createWrapper(): ({ children }: { children: ReactNode }) => ReactNode {
  return ({ children }: { children: ReactNode }) => (
    <NowPlayingProvider>{children}</NowPlayingProvider>
  );
}

describe("useNowPlaying", () => {
  it("returns null currentSong by default", () => {
    const { result } = renderHook(() => useNowPlaying(), { wrapper: createWrapper() });
    expect(result.current.currentSong).toBeNull();
  });

  it("returns default isPlaying=false", () => {
    const { result } = renderHook(() => useNowPlaying(), { wrapper: createWrapper() });
    expect(result.current.isPlaying).toBe(false);
  });

  it("returns default volume=0.8", () => {
    const { result } = renderHook(() => useNowPlaying(), { wrapper: createWrapper() });
    expect(result.current.volume).toBe(0.8);
  });

  it("returns default isMuted=true", () => {
    const { result } = renderHook(() => useNowPlaying(), { wrapper: createWrapper() });
    expect(result.current.isMuted).toBe(true);
  });

  it("updates currentSong when setCurrentSong is called", () => {
    const { result } = renderHook(() => useNowPlaying(), { wrapper: createWrapper() });

    const mockSong: NowPlaying = {
      id: 1,
      youtube_id: "abc123",
      title: "Test Song",
      thumbnail_url: null,
      added_by_name: "tester",
      vote_count: 2,
      duration_seconds: 180,
    };

    act(() => {
      result.current.setCurrentSong(mockSong);
    });

    expect(result.current.currentSong).toEqual(mockSong);
  });

  it("updates isPlaying when setIsPlaying is called", () => {
    const { result } = renderHook(() => useNowPlaying(), { wrapper: createWrapper() });

    act(() => {
      result.current.setIsPlaying(true);
    });

    expect(result.current.isPlaying).toBe(true);
  });

  it("returns defaults when used outside provider (context defaults)", () => {
    // useNowPlaying uses useContext with a default value, so it won't throw
    const { result } = renderHook(() => useNowPlaying());
    expect(result.current.currentSong).toBeNull();
    expect(result.current.isPlaying).toBe(false);
  });
});
