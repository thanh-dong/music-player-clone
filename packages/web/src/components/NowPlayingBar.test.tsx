import type { NowPlaying } from "@music-player/shared";
import { act, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MUTE_UNTIL_NEXT_EVENT } from "../lib/mute-until-next-event.js";
import { sliderToGain } from "../lib/volume.js";
import { NowPlayingBar } from "./NowPlayingBar.js";

const mockSetVolume = vi.hoisted(() => vi.fn());

// Mock the audio stream hook
vi.mock("../hooks/useAudioStream.js", () => ({
  useAudioStream: () => ({
    streamState: "idle",
    currentTime: 0,
    setVolume: mockSetVolume,
    startListening: vi.fn(),
  }),
}));

// Mock the SeekProgressBar to avoid its internal complexity
vi.mock("./SeekProgressBar.js", () => ({
  SeekProgressBar: (props: Record<string, unknown>) => (
    <div
      data-testid="seek-progress-bar"
      data-duration={props.duration}
      data-disabled={String(Boolean(props.isDisabled))}
    />
  ),
}));

// Mock the listeners hook
vi.mock("../hooks/useListeners.js", () => ({
  useListeners: () => {},
}));

// Mock audio-autostart
vi.mock("../lib/audio-autostart.js", () => ({
  AUTO_START_AUDIO_EVENT: "auto-start-audio",
}));

beforeEach(() => {
  mockSetVolume.mockClear();
  // Ensure localStorage is available (jsdom sometimes has issues)
  const store: Record<string, string> = {};
  vi.stubGlobal("localStorage", {
    getItem: vi.fn((key: string) => store[key] ?? null),
    setItem: vi.fn((key: string, value: string) => {
      store[key] = value;
    }),
    removeItem: vi.fn((key: string) => {
      delete store[key];
    }),
    clear: vi.fn(() => {
      for (const key of Object.keys(store)) delete store[key];
    }),
    get length() {
      return Object.keys(store).length;
    },
    key: vi.fn((index: number) => Object.keys(store)[index] ?? null),
  });
});

const baseSong: NowPlaying = {
  id: 1,
  youtube_id: "dQw4w9WgXcQ",
  title: "Never Gonna Give You Up",
  thumbnail_url: "https://img.youtube.com/vi/dQw4w9WgXcQ/mqdefault.jpg",
  added_by_name: "testuser",
  vote_count: 5,
  duration_seconds: 213,
};

describe("NowPlayingBar", () => {
  const defaultProps = {
    song: null as NowPlaying | null,
    isAdmin: false,
    onSeekBroadcast: vi.fn(),
    isSeekPending: false,
    karaokeMode: false,
    videoReady: false,
    user: null,
    skipUsed: false,
    skipFeatureEnabled: true,
    onSkip: vi.fn(),
    isSkipPending: false,
    reactions: [],
    currentUserId: null,
    onToggleReaction: vi.fn(),
  };

  it("shows placeholder when no track is playing", () => {
    render(<NowPlayingBar {...defaultProps} />);
    expect(screen.getByText("Nothing playing right now")).toBeInTheDocument();
    expect(screen.getByText("Pick a track to start the broadcast")).toBeInTheDocument();
  });

  it("shows loading state when isLoading is true", () => {
    render(<NowPlayingBar {...defaultProps} isLoading={true} />);
    expect(screen.getByText("Loading current broadcast...")).toBeInTheDocument();
  });

  it("shows STANDBY badge when no song", () => {
    render(<NowPlayingBar {...defaultProps} />);
    expect(screen.getByText("STANDBY")).toBeInTheDocument();
  });

  it("shows LOADING badge when loading and no song", () => {
    render(<NowPlayingBar {...defaultProps} isLoading={true} />);
    expect(screen.getByText("LOADING")).toBeInTheDocument();
  });

  it("shows track title when a song is playing", () => {
    render(<NowPlayingBar {...defaultProps} song={baseSong} />);
    const titles = screen.getAllByText("Never Gonna Give You Up");
    expect(titles.length).toBeGreaterThanOrEqual(1);
  });

  it("shows added_by_name for current song", () => {
    render(<NowPlayingBar {...defaultProps} song={baseSong} />);
    expect(screen.getAllByText("by @testuser").length).toBeGreaterThanOrEqual(1);
  });

  it("shows vote count for current song", () => {
    render(<NowPlayingBar {...defaultProps} song={baseSong} />);
    expect(screen.getAllByText("5").length).toBeGreaterThanOrEqual(1);
  });

  it("renders the SeekProgressBar with duration", () => {
    render(<NowPlayingBar {...defaultProps} song={baseSong} />);
    const seekBars = screen.getAllByTestId("seek-progress-bar");
    expect(seekBars[0]).toHaveAttribute("data-duration", "213");
  });

  it("disables seek bar while song is processing", () => {
    render(
      <NowPlayingBar
        {...defaultProps}
        song={{
          ...baseSong,
          stream_state: "processing",
        }}
      />,
    );
    const seekBars = screen.getAllByTestId("seek-progress-bar");
    expect(seekBars[0]).toHaveAttribute("data-disabled", "true");
  });

  it("clears flag-triggered mute-until-next after unflagging", () => {
    const { rerender } = render(
      <NowPlayingBar {...defaultProps} song={baseSong} userFlaggedNowPlaying={false} />,
    );

    act(() => {
      window.dispatchEvent(new Event(MUTE_UNTIL_NEXT_EVENT));
    });

    act(() => {
      rerender(<NowPlayingBar {...defaultProps} song={baseSong} userFlaggedNowPlaying={true} />);
    });
    act(() => {
      rerender(<NowPlayingBar {...defaultProps} song={baseSong} userFlaggedNowPlaying={false} />);
    });

    expect(screen.queryByText("MUTED TIL NEXT")).not.toBeInTheDocument();
    expect(screen.queryByText("This song is muted until next song")).not.toBeInTheDocument();
  });

  it("restores lastNonZeroVolume from nonzero localStorage key on song change after muteUntilNext", () => {
    // Simulate: user had volume 0.6, then muted, then reloaded
    window.localStorage.setItem("silentiumfm:volume", "0");
    window.localStorage.setItem("silentiumfm:volume:nonzero", "0.6");

    const { rerender } = render(<NowPlayingBar {...defaultProps} song={baseSong} />);

    // Trigger muteUntilNext
    act(() => {
      window.dispatchEvent(new Event(MUTE_UNTIL_NEXT_EVENT));
    });

    // Song changes → should restore volume to 0.6, NOT DEFAULT_VOLUME (0.8)
    act(() => {
      rerender(<NowPlayingBar {...defaultProps} song={{ ...baseSong, youtube_id: "newSongId" }} />);
    });

    // Should call setVolume with sliderToGain(0.6) = 0.36, not sliderToGain(0.8) = 0.64
    expect(mockSetVolume).toHaveBeenCalledWith(sliderToGain(0.6));
    expect(mockSetVolume).not.toHaveBeenCalledWith(sliderToGain(0.8));
  });

  it("keeps scheduled mute active after unflagging", () => {
    const { rerender } = render(
      <NowPlayingBar
        {...defaultProps}
        song={baseSong}
        userMutedNowPlaying={true}
        userFlaggedNowPlaying={false}
      />,
    );

    expect(screen.getAllByText("This song is muted until next song").length).toBeGreaterThan(0);

    act(() => {
      window.dispatchEvent(new Event(MUTE_UNTIL_NEXT_EVENT));
    });

    act(() => {
      rerender(
        <NowPlayingBar
          {...defaultProps}
          song={baseSong}
          userMutedNowPlaying={true}
          userFlaggedNowPlaying={true}
        />,
      );
    });

    act(() => {
      rerender(
        <NowPlayingBar
          {...defaultProps}
          song={baseSong}
          userMutedNowPlaying={true}
          userFlaggedNowPlaying={false}
        />,
      );
    });

    expect(screen.getAllByText("This song is muted until next song").length).toBeGreaterThan(0);
    expect(screen.queryByText("This song is muted because you flagged it")).not.toBeInTheDocument();
  });
});
