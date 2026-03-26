import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SettingsPage } from "./settings.js";

const fetchSettingsMock = vi.fn();
const fetchScheduleMock = vi.fn();
const fetchCookieStatusMock = vi.fn();
const fetchBinaryStatusMock = vi.fn();
let currentSearch: { section?: "general" | "schedule" | "cookies" | "binaries" } = {};
const navigateMock = vi.fn(({ search }: { search?: typeof currentSearch }) => {
  currentSearch = search ?? {};
});

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => () => ({}),
  redirect: vi.fn(),
  useNavigate: () => navigateMock,
  useSearch: () => currentSearch,
}));

vi.mock("../../../components/AdminNav.js", () => ({
  AdminNav: () => <div>Admin Nav</div>,
}));

vi.mock("../../../components/PageWrapper.js", () => ({
  PageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

vi.mock("../../../components/RouteErrorFallback.js", () => ({
  RouteErrorFallback: () => <div>Route error</div>,
}));

vi.mock("../../../components/doodles/index.js", () => ({
  VinylDoodle: ({ className }: { className?: string }) => <div className={className}>spinner</div>,
}));

vi.mock("../../../lib/socket.js", () => ({
  socket: {
    on: vi.fn(),
    off: vi.fn(),
  },
}));

vi.mock("../../../lib/admin.js", () => ({
  addScheduleWindow: vi.fn(),
  cancelBinaryUpdate: vi.fn(),
  checkBinaryUpdates: vi.fn(),
  deleteCookies: vi.fn(),
  deleteScheduleWindow: vi.fn(),
  fetchBinaryStatus: () => fetchBinaryStatusMock(),
  fetchCookieStatus: () => fetchCookieStatusMock(),
  fetchSchedule: () => fetchScheduleMock(),
  fetchSettings: () => fetchSettingsMock(),
  requireAdmin: vi.fn(),
  updateBinary: vi.fn(),
  updateScheduleConfig: vi.fn(),
  updateScheduleWindow: vi.fn(),
  updateSettings: vi.fn(),
  uploadCookies: vi.fn(),
  fetchBinaryAutoUpdateConfig: vi.fn().mockResolvedValue({ enabled: false, time: "03:00" }),
  updateBinaryAutoUpdateConfig: vi.fn(),
}));

function createWrapper(): ({ children }: { children: ReactNode }) => ReactNode {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}

beforeEach(() => {
  fetchSettingsMock.mockReset();
  fetchScheduleMock.mockReset();
  fetchCookieStatusMock.mockReset();
  fetchBinaryStatusMock.mockReset();
  navigateMock.mockClear();
  currentSearch = {};

  fetchSettingsMock.mockResolvedValue({
    daily_song_limit: 5,
    flag_threshold: 3,
    max_song_duration: 240,
  });
  fetchScheduleMock.mockResolvedValue({
    enabled: false,
    finish_current_song: false,
    timezone: "UTC",
    windows: [],
  });
  fetchCookieStatusMock.mockResolvedValue({
    status: "none",
    uploadedAt: null,
    lastValidatedAt: null,
    expiresAt: null,
  });
  fetchBinaryStatusMock.mockResolvedValue({
    ytDlp: { version: "2026.01.01" },
    ffmpeg: { version: "7.0" },
  });
});

describe("SettingsPage", () => {
  it("renders a settings overview and opens the general editor", async () => {
    const user = userEvent.setup();

    const { rerender } = render(<SettingsPage />, { wrapper: createWrapper() });

    expect(await screen.findByRole("button", { name: /general/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /playback schedule/i })).toBeInTheDocument();
    expect(screen.queryByText(/Pick one area to edit at a time/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/General snapshot/i)).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /general/i }));
    rerender(<SettingsPage />);

    expect(navigateMock).toHaveBeenCalledWith({
      to: "/admin/settings",
      search: { section: "general" },
    });
    expect(screen.getByRole("button", { name: /back to settings overview/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^save$/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /^cancel$/i })).toBeInTheDocument();
  });

  it("returns from a focused editor back to the overview", async () => {
    const user = userEvent.setup();

    const { rerender } = render(<SettingsPage />, { wrapper: createWrapper() });

    await user.click(await screen.findByRole("button", { name: /youtube cookies/i }));
    rerender(<SettingsPage />);
    await user.click(screen.getByRole("button", { name: /back to settings overview/i }));
    rerender(<SettingsPage />);

    expect(screen.getByRole("button", { name: /system binaries/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /youtube cookies/i })).toBeInTheDocument();
  });

  it("shows pill-based overview content for binaries and cookies", async () => {
    fetchCookieStatusMock.mockResolvedValue({
      status: "active",
      uploadedAt: "2026-03-10T00:00:00.000Z",
      lastValidatedAt: "2026-03-11T00:00:00.000Z",
      expiresAt: "2026-04-01T12:00:00.000Z",
    });

    render(<SettingsPage />, { wrapper: createWrapper() });

    expect(await screen.findByText("yt-dlp")).toBeInTheDocument();
    expect(screen.getByText("ffmpeg")).toBeInTheDocument();
    expect(screen.getByText(/Expires Apr 1, 2026/i)).toBeInTheDocument();
  });

  it("shows cookie badge and stacked metadata with expiry warning", async () => {
    const user = userEvent.setup();
    const soonExpiry = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString();

    fetchCookieStatusMock.mockResolvedValue({
      status: "active",
      uploadedAt: "2026-03-10T00:00:00.000Z",
      lastValidatedAt: "2026-03-11T00:00:00.000Z",
      expiresAt: soonExpiry,
    });

    const { rerender } = render(<SettingsPage />, { wrapper: createWrapper() });

    await user.click(await screen.findByRole("button", { name: /youtube cookies/i }));
    rerender(<SettingsPage />);

    expect(screen.getByText("Active")).toBeInTheDocument();
    expect(screen.getByText("Expires soon")).toBeInTheDocument();
    expect(screen.getByText("Uploaded")).toBeInTheDocument();
    expect(screen.getByText("Last validated")).toBeInTheDocument();
    expect(screen.getByText("Expires")).toBeInTheDocument();
    expect(screen.getByText("Mar 10, 2026")).toBeInTheDocument();
    expect(screen.getByText("Mar 11, 2026")).toBeInTheDocument();
  });

  it("respects the section search param on first render", async () => {
    currentSearch = { section: "cookies" };

    render(<SettingsPage />, { wrapper: createWrapper() });

    expect(await screen.findByRole("heading", { name: "YouTube Cookies" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /back to settings overview/i })).toBeInTheDocument();
  });
});
