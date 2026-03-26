export { extractYoutubeId, normalizeYoutubeUrl } from "@music-player/shared";

export function extractYouTubePlaylistId(value: string): string | null {
  try {
    const parsed = new URL(value);
    const playlistId = parsed.searchParams.get("list");

    if (!playlistId || playlistId.trim() === "") {
      return null;
    }

    if (
      parsed.hostname === "youtube.com" ||
      parsed.hostname === "www.youtube.com" ||
      parsed.hostname === "m.youtube.com" ||
      parsed.hostname === "youtu.be"
    ) {
      return playlistId;
    }

    return null;
  } catch {
    return null;
  }
}

export function formatDuration(totalSeconds: number): string {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainingSeconds = seconds % 60;

  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(remainingSeconds).padStart(2, "0")}`;
  }

  return `${minutes}:${String(remainingSeconds).padStart(2, "0")}`;
}
