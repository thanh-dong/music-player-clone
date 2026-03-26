import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { AddSongSection } from "./AddSongSection.js";

// Mock server function modules
vi.mock("../lib/songs.js", () => ({
  addSong: vi.fn(),
  getTodayCount: vi.fn().mockResolvedValue({ count: 0, limit: 10 }),
  previewSong: vi.fn(),
  searchSongs: vi.fn().mockResolvedValue([]),
}));

vi.mock("../lib/admin.js", () => ({
  importPlaylist: vi.fn(),
}));

// Mock OfflineContext — import React inside factory since vi.mock is hoisted
vi.mock("../routes/_app.js", async () => {
  const ReactMod = await import("react");
  return { OfflineContext: ReactMod.createContext(false) };
});

function createWrapper(): ({ children }: { children: ReactNode }) => ReactNode {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}

describe("AddSongSection", () => {
  it("renders the section heading", () => {
    render(<AddSongSection />, { wrapper: createWrapper() });
    expect(screen.getByText("Add a Song")).toBeInTheDocument();
  });

  it("renders the URL input", () => {
    render(<AddSongSection />, { wrapper: createWrapper() });
    const input = screen.getByPlaceholderText("Paste YouTube link or search songs");
    expect(input).toBeInTheDocument();
  });

  it("renders the Add Song submit button", () => {
    render(<AddSongSection />, { wrapper: createWrapper() });
    expect(screen.getByText("Add Song")).toBeInTheDocument();
  });

  it("submit button is disabled when input is empty", () => {
    render(<AddSongSection />, { wrapper: createWrapper() });
    const button = screen.getByText("Add Song").closest("button");
    expect(button).toBeDisabled();
  });
});
