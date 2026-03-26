import type { NowPlaying } from "@music-player/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { RadioPage } from "./radio.js";

const fetchPublicNowPlayingMock = vi.fn();
const fetchPublicUpNextMock = vi.fn();

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => () => ({}),
  useRouteContext: () => ({ user: null }),
}));

vi.mock("../hooks/useAudioStream.js", () => ({
  useAudioStream: () => ({
    streamState: "idle",
    currentTime: 0,
    streamInfo: null,
    error: null,
    setVolume: vi.fn(),
    startListening: vi.fn(),
  }),
}));

vi.mock("../lib/playlist.js", () => ({
  fetchPublicNowPlaying: () => fetchPublicNowPlayingMock(),
  fetchPublicUpNext: () => fetchPublicUpNextMock(),
}));

vi.mock("../lib/socket.js", () => ({
  socket: {
    on: vi.fn(),
    off: vi.fn(),
  },
}));

function createWrapper(): ({ children }: { children: ReactNode }) => ReactNode {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}

beforeEach(() => {
  fetchPublicNowPlayingMock.mockReset();
  fetchPublicUpNextMock.mockReset();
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

describe("RadioPage", () => {
  it("renders login link", async () => {
    fetchPublicNowPlayingMock.mockResolvedValue(null);
    fetchPublicUpNextMock.mockResolvedValue(null);

    render(<RadioPage />, { wrapper: createWrapper() });

    expect(screen.getAllByText("Login with Slack").length).toBeGreaterThan(0);

    await waitFor(() => {
      expect(fetchPublicNowPlayingMock).toHaveBeenCalled();
      expect(fetchPublicUpNextMock).not.toHaveBeenCalled();
    });
  });

  it("shows standby state when no song is active", async () => {
    fetchPublicNowPlayingMock.mockResolvedValue(null);
    fetchPublicUpNextMock.mockResolvedValue(null);

    render(<RadioPage />, { wrapper: createWrapper() });

    await waitFor(() => {
      expect(screen.getByText("No live broadcast right now")).toBeInTheDocument();
    });
    expect(screen.queryByText("Up Next")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Start listening" })).toBeDisabled();
  });

  it("renders now playing metadata when song exists", async () => {
    const song: NowPlaying = {
      id: 42,
      youtube_id: "abc123",
      title: "Test Radio Song",
      thumbnail_url: null,
      added_by_name: "alice",
      vote_count: 5,
      duration_seconds: 200,
      started_at_ms: null,
      paused_at_seconds: null,
      stream_state: "processing",
    };
    fetchPublicNowPlayingMock.mockResolvedValue(song);
    fetchPublicUpNextMock.mockResolvedValue(null);

    render(<RadioPage />, { wrapper: createWrapper() });

    await waitFor(() => {
      expect(screen.getByText("Test Radio Song")).toBeInTheDocument();
    });
    await waitFor(() => {
      expect(fetchPublicUpNextMock).toHaveBeenCalled();
    });
    expect(screen.getByText("Added by @alice")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Start listening" })).toBeEnabled();
  });

  it("shows karaoke login gate when karaoke mode is active", async () => {
    const song: NowPlaying = {
      id: 42,
      youtube_id: "abc123",
      title: "Test Radio Song",
      thumbnail_url: null,
      added_by_name: "alice",
      vote_count: 5,
      duration_seconds: 200,
      karaoke_active: true,
    };
    fetchPublicNowPlayingMock.mockResolvedValue(song);
    fetchPublicUpNextMock.mockResolvedValue(null);

    render(<RadioPage />, { wrapper: createWrapper() });

    await waitFor(() => {
      expect(screen.getByText("KARAOKE MODE ON")).toBeInTheDocument();
    });
    expect(screen.getByText("Please login to use karaoke")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Start listening" })).not.toBeInTheDocument();
  });
});
