import { YOUTUBE_API_KEY, YOUTUBE_API_KEYS } from "./config.js";

// ── Key rotation state ──────────────────────────────────────
let activeKeys: string[] = [...YOUTUBE_API_KEYS];
const exhaustedKeys = new Set<string>();
let currentIndex = 0;

export function getApiKey(): string {
  if (activeKeys.length === 0) {
    return process.env.YOUTUBE_API_KEY ?? YOUTUBE_API_KEY;
  }
  if (exhaustedKeys.size >= activeKeys.length) return "";
  // Advance past exhausted keys
  for (let i = 0; i < activeKeys.length; i++) {
    const idx = (currentIndex + i) % activeKeys.length;
    if (!exhaustedKeys.has(activeKeys[idx])) {
      currentIndex = idx;
      return activeKeys[idx];
    }
  }
  return "";
}

export function markKeyExhausted(key: string): void {
  exhaustedKeys.add(key);
  // Advance to next non-exhausted key
  for (let i = 1; i <= activeKeys.length; i++) {
    const idx = (currentIndex + i) % activeKeys.length;
    if (!exhaustedKeys.has(activeKeys[idx])) {
      currentIndex = idx;
      return;
    }
  }
}

export function hasAvailableKeys(): boolean {
  return exhaustedKeys.size < activeKeys.length;
}

export function resetApiKeys(): void {
  exhaustedKeys.clear();
  currentIndex = 0;
}

/** @internal Exposed for testing only */
export function _setActiveKeys(keys: string[]): void {
  activeKeys = [...keys];
  exhaustedKeys.clear();
  currentIndex = 0;
}

export async function withKeyRotation<T>(
  fn: (apiKey: string) => Promise<T>,
  isQuotaError: (error: unknown) => boolean,
): Promise<T> {
  const maxRetries = activeKeys.length;
  for (let attempt = 0; attempt < maxRetries; attempt++) {
    const key = getApiKey();
    if (!key) break;
    try {
      return await fn(key);
    } catch (err) {
      if (isQuotaError(err) && hasAvailableKeys()) {
        markKeyExhausted(key);
        continue;
      }
      throw err;
    }
  }
  throw new Error("YouTube API quota exceeded: all keys exhausted");
}

export const YT_CATEGORIES: Record<string, string> = {
  "1": "Film & Animation",
  "2": "Autos & Vehicles",
  "10": "Music",
  "15": "Pets & Animals",
  "17": "Sports",
  "18": "Short Movies",
  "19": "Travel & Events",
  "20": "Gaming",
  "21": "Videoblogging",
  "22": "People & Blogs",
  "23": "Comedy",
  "24": "Entertainment",
  "25": "News & Politics",
  "26": "Howto & Style",
  "27": "Education",
  "28": "Science & Technology",
  "29": "Nonprofits & Activism",
  "30": "Movies",
  "43": "Shows",
  "44": "Trailers",
};

export interface VideoMetadata {
  title: string;
  thumbnail_url: string;
  embeddable: boolean | null;
  duration_seconds: number | null;
  category: string | null;
  tags: string[];
}

export interface YouTubeSearchResult {
  youtube_id: string;
  youtube_url: string;
  title: string;
  thumbnail_url: string;
  channel: string;
  duration_seconds: number | null;
}

export interface PlaylistVideoFetchResult {
  videoIds: string[];
  skippedUnavailable: number;
}

export function parseISO8601Duration(duration: string): number {
  const match = duration.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!match) return 0;
  const hours = parseInt(match[1] ?? "0", 10);
  const minutes = parseInt(match[2] ?? "0", 10);
  const seconds = parseInt(match[3] ?? "0", 10);
  return hours * 3600 + minutes * 60 + seconds;
}

export function extractYouTubePlaylistId(url: string): string | null {
  try {
    const parsed = new URL(url);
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

interface YouTubePlaylistItem {
  snippet?: {
    title?: string;
    resourceId?: {
      videoId?: string;
    };
  };
}

interface YouTubePlaylistApiResponse {
  items?: YouTubePlaylistItem[];
  nextPageToken?: string;
  pageInfo?: { totalResults?: number };
  error?: {
    errors?: Array<{ reason?: string; message?: string }>;
    message?: string;
  };
}

export interface PlaylistPreviewResult {
  total_videos: number;
  available_count: number;
  unavailable_count: number;
  first_video: { youtube_id: string; title: string } | null;
}

export async function previewPlaylist(playlistUrl: string): Promise<PlaylistPreviewResult> {
  const apiKey = getApiKey();
  if (!apiKey) {
    throw new Error("Playlist preview is unavailable: YOUTUBE_API_KEY is not configured");
  }

  const playlistId = extractYouTubePlaylistId(playlistUrl);
  if (!playlistId) {
    throw new Error("Invalid YouTube playlist URL");
  }

  let available = 0;
  let unavailable = 0;
  let firstVideo: { youtube_id: string; title: string } | null = null;
  let totalResults = 0;
  let nextPageToken: string | undefined;

  // Fetch all pages to get accurate available count (deleted/private videos are inline)
  do {
    const params = new URLSearchParams({
      part: "snippet",
      playlistId,
      maxResults: "50",
      key: apiKey,
    });
    if (nextPageToken) params.set("pageToken", nextPageToken);

    const res = await fetch(
      `https://www.googleapis.com/youtube/v3/playlistItems?${params.toString()}`,
    );
    const json = (await res.json()) as YouTubePlaylistApiResponse;

    if (!res.ok) {
      throw new Error(json.error?.message ?? "Failed to fetch playlist info");
    }

    if (totalResults === 0) {
      totalResults = json.pageInfo?.totalResults ?? 0;
    }

    for (const item of json.items ?? []) {
      const title = item.snippet?.title?.trim() ?? "";
      const videoId = item.snippet?.resourceId?.videoId?.trim() ?? "";
      const lowerTitle = title.toLowerCase();

      if (!videoId || lowerTitle === "deleted video" || lowerTitle === "private video") {
        unavailable += 1;
        continue;
      }

      available += 1;
      if (!firstVideo) {
        firstVideo = { youtube_id: videoId, title };
      }
    }

    nextPageToken = json.nextPageToken;
  } while (nextPageToken);

  return {
    total_videos: totalResults,
    available_count: available,
    unavailable_count: unavailable,
    first_video: firstVideo,
  };
}

export async function fetchPlaylistVideoIds(
  playlistUrl: string,
  maxResults = 200,
): Promise<PlaylistVideoFetchResult> {
  if (!getApiKey()) {
    throw new Error("Playlist import is unavailable: YOUTUBE_API_KEY is not configured");
  }

  const playlistId = extractYouTubePlaylistId(playlistUrl);
  if (!playlistId) {
    throw new Error("Invalid YouTube playlist URL");
  }

  const videoIds: string[] = [];
  const seen = new Set<string>();
  let skippedUnavailable = 0;
  let nextPageToken: string | undefined;

  while (videoIds.length < maxResults) {
    const pageSize = Math.min(50, maxResults - videoIds.length);
    const params = new URLSearchParams({
      part: "snippet",
      playlistId,
      maxResults: String(pageSize),
    });

    if (nextPageToken) {
      params.set("pageToken", nextPageToken);
    }

    let pageJson: YouTubePlaylistApiResponse | undefined;
    const maxRetries = YOUTUBE_API_KEYS.length || 1;
    for (let keyAttempt = 0; keyAttempt < maxRetries; keyAttempt++) {
      const currentKey = getApiKey();
      if (!currentKey) {
        throw new Error("Playlist import is temporarily unavailable: API quota exceeded");
      }
      params.set("key", currentKey);

      const res = await fetch(
        `https://www.googleapis.com/youtube/v3/playlistItems?${params.toString()}`,
      );
      const json = (await res.json()) as YouTubePlaylistApiResponse;

      if (!res.ok) {
        const reason = json.error?.errors?.[0]?.reason;
        if (reason === "quotaExceeded" && hasAvailableKeys()) {
          markKeyExhausted(currentKey);
          continue;
        }
        throw new Error(json.error?.message ?? "Failed to fetch playlist items");
      }

      pageJson = json;
      break;
    }

    if (!pageJson) {
      throw new Error("Playlist import is temporarily unavailable: API quota exceeded");
    }

    for (const item of pageJson.items ?? []) {
      const title = item.snippet?.title?.trim().toLowerCase() ?? "";
      const videoId = item.snippet?.resourceId?.videoId?.trim() ?? "";

      if (!videoId || title === "deleted video" || title === "private video") {
        skippedUnavailable += 1;
        continue;
      }

      if (seen.has(videoId)) {
        continue;
      }

      seen.add(videoId);
      videoIds.push(videoId);
    }

    nextPageToken = pageJson.nextPageToken;
    if (!nextPageToken) {
      break;
    }
  }

  return { videoIds, skippedUnavailable };
}

// Re-export from sub-modules for backward compatibility
export { fetchVideoMetadata } from "./youtube-metadata.js";
export { searchYouTubeVideos } from "./youtube-search.js";
