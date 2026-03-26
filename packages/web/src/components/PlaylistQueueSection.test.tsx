import type { PlaylistResponse } from "@music-player/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { PlaylistQueueSection } from "./PlaylistQueueSection.js";

const { mockAdminRemoveSong, mockReorderQueue, mockUserRemoveSong } = vi.hoisted(() => ({
  mockAdminRemoveSong: vi.fn(),
  mockReorderQueue: vi.fn(),
  mockUserRemoveSong: vi.fn(),
}));

// Mock dependencies
vi.mock("../hooks/usePlayController.js", () => ({
  usePlayController: () => ({
    play: vi.fn(),
    pendingSongId: null,
  }),
}));

vi.mock("../lib/admin.js", () => ({
  removeSong: mockAdminRemoveSong,
  reorderQueue: mockReorderQueue,
}));

vi.mock("../lib/songs.js", () => ({
  removeSong: mockUserRemoveSong,
}));

vi.mock("../lib/flags.js", () => ({
  flagSong: vi.fn(),
  unflagSong: vi.fn(),
}));

vi.mock("../lib/voting.js", () => ({
  toggleVote: vi.fn(),
}));

vi.mock("../lib/playlist.js", () => ({
  fetchNowPlaying: vi.fn().mockResolvedValue(null),
}));

vi.mock("../lib/format.js", () => ({
  formatDuration: (s: number | null) =>
    s === null ? "-:--" : `${Math.floor((s ?? 0) / 60)}:${String((s ?? 0) % 60).padStart(2, "0")}`,
}));

vi.mock("../lib/youtube.js", () => ({
  youtubeThumbnail: (id: string) => `https://img.youtube.com/vi/${id}/default.jpg`,
}));

vi.mock("../lib/audio-autostart.js", () => ({
  requestAutoStartAudio: vi.fn(),
}));

// Mock framer-motion
vi.mock("framer-motion", () => ({
  AnimatePresence: ({ children }: { children: ReactNode }) => <>{children}</>,
  motion: {
    div: ({ children }: Record<string, unknown>) => <div>{children as ReactNode}</div>,
    button: ({ children }: Record<string, unknown>) => (
      <button type="button">{children as ReactNode}</button>
    ),
  },
}));

vi.mock("./BlockButton.js", () => ({
  BlockButton: () => <div data-testid="block-button" />,
}));

vi.mock("./ReplayConfirmModal.js", () => ({
  ReplayConfirmModal: () => null,
}));

function createWrapper(): ({ children }: { children: ReactNode }) => ReactNode {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}

const emptyPlaylist: PlaylistResponse = {
  songs: [],
  is_fallback: false,
  fallback_date: null,
  is_custom_order: false,
  muted_youtube_ids: [],
};

const playlistWithSongs: PlaylistResponse = {
  songs: [
    {
      id: 1,
      rank: 1,
      youtube_id: "abc123",
      title: "Test Song Alpha",
      thumbnail_url: null,
      added_by: "user1",
      added_by_name: "Alice",
      duration_seconds: 180,
      created_at: "2026-03-05T10:00:00Z",
      vote_count: 3,
      user_voted: false,
      user_downvoted: false,
      user_flagged: false,
      played: false,
      reactions: [],
    },
    {
      id: 2,
      rank: 2,
      youtube_id: "def456",
      title: "Test Song Beta",
      thumbnail_url: null,
      added_by: "user2",
      added_by_name: "Bob",
      duration_seconds: 240,
      created_at: "2026-03-05T10:01:00Z",
      vote_count: 1,
      user_voted: true,
      user_downvoted: false,
      user_flagged: false,
      played: false,
      reactions: [],
    },
  ],
  is_fallback: false,
  fallback_date: null,
  is_custom_order: false,
  muted_youtube_ids: [],
};

describe("PlaylistQueueSection", () => {
  it("returns null when data is undefined", () => {
    const { container } = render(
      <PlaylistQueueSection
        data={undefined}
        userId="user1"
        isAdmin={false}
        nowPlayingId={null}
        nowPlayingStreamState={null}
      />,
      { wrapper: createWrapper() },
    );
    expect(container.innerHTML).toBe("");
  });

  it("shows empty state message when no songs", () => {
    render(
      <PlaylistQueueSection
        data={emptyPlaylist}
        userId="user1"
        isAdmin={false}
        nowPlayingId={null}
        nowPlayingStreamState={null}
      />,
      {
        wrapper: createWrapper(),
      },
    );
    expect(screen.getByText("No songs in the queue yet")).toBeInTheDocument();
  });

  it("renders the Playlist Queue header", () => {
    render(
      <PlaylistQueueSection
        data={playlistWithSongs}
        userId="user1"
        isAdmin={false}
        nowPlayingId={null}
        nowPlayingStreamState={null}
      />,
      {
        wrapper: createWrapper(),
      },
    );
    expect(screen.getByText("Playlist Queue")).toBeInTheDocument();
  });

  it("renders song titles", () => {
    render(
      <PlaylistQueueSection
        data={playlistWithSongs}
        userId="user1"
        isAdmin={false}
        nowPlayingId={null}
        nowPlayingStreamState={null}
      />,
      {
        wrapper: createWrapper(),
      },
    );
    expect(screen.getByText("Test Song Alpha")).toBeInTheDocument();
    expect(screen.getByText("Test Song Beta")).toBeInTheDocument();
  });

  it("renders added_by_name for each song", () => {
    render(
      <PlaylistQueueSection
        data={playlistWithSongs}
        userId="user1"
        isAdmin={false}
        nowPlayingId={null}
        nowPlayingStreamState={null}
      />,
      {
        wrapper: createWrapper(),
      },
    );
    expect(screen.getByText("@Alice")).toBeInTheDocument();
    expect(screen.getByText("@Bob")).toBeInTheDocument();
  });

  it("shows per-song mute scheduling bell buttons", () => {
    render(
      <PlaylistQueueSection
        data={playlistWithSongs}
        userId="user1"
        isAdmin={false}
        nowPlayingId={null}
        nowPlayingStreamState={null}
      />,
      {
        wrapper: createWrapper(),
      },
    );

    expect(screen.getAllByLabelText("Mute when this song plays")).toHaveLength(2);
  });

  it("shows remove button for non-admin on own songs", () => {
    render(
      <PlaylistQueueSection
        data={playlistWithSongs}
        userId="user1"
        isAdmin={false}
        nowPlayingId={null}
        nowPlayingStreamState={null}
      />,
      {
        wrapper: createWrapper(),
      },
    );

    // Both songs show the trash button; the one owned by user1 is enabled
    const buttons = screen.getAllByLabelText("Remove song");
    const enabled = buttons.filter((b) => !b.hasAttribute("disabled"));
    expect(enabled).toHaveLength(1);
  });

  it("disables remove button for non-admin on other users songs", () => {
    render(
      <PlaylistQueueSection
        data={playlistWithSongs}
        userId="user3"
        isAdmin={false}
        nowPlayingId={null}
        nowPlayingStreamState={null}
      />,
      {
        wrapper: createWrapper(),
      },
    );

    // Buttons are rendered but all disabled since user3 owns neither song
    const buttons = screen.getAllByLabelText("Remove song");
    for (const btn of buttons) {
      expect(btn).toBeDisabled();
    }
  });

  it("removes own song through non-admin endpoint", async () => {
    mockUserRemoveSong.mockResolvedValue(undefined);

    render(
      <PlaylistQueueSection
        data={playlistWithSongs}
        userId="user1"
        isAdmin={false}
        nowPlayingId={null}
        nowPlayingStreamState={null}
      />,
      {
        wrapper: createWrapper(),
      },
    );

    // Click the enabled remove button (user1's song)
    const buttons = screen.getAllByLabelText("Remove song");
    const enabledButton = buttons.find((b) => !b.hasAttribute("disabled"));
    if (!enabledButton) throw new Error("Expected an enabled remove button");
    fireEvent.click(enabledButton);
    fireEvent.click(screen.getByRole("button", { name: "Remove Song" }));

    await waitFor(() => {
      expect(mockUserRemoveSong).toHaveBeenCalledWith({ data: { song_id: 1 } });
    });
    expect(mockAdminRemoveSong).not.toHaveBeenCalled();
  });
});
