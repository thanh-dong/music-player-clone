import type { YouTubeSearchResult } from "./youtube.js";
import { getApiKey, parseISO8601Duration, withKeyRotation } from "./youtube.js";

class YouTubeQuotaError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "YouTubeQuotaError";
  }
}

function isQuotaError(err: unknown): boolean {
  return err instanceof YouTubeQuotaError;
}

interface YouTubeSearchApiItem {
  id?: { videoId?: string };
  snippet: {
    title: string;
    channelTitle: string;
    thumbnails: { high?: { url: string }; medium?: { url: string }; default?: { url: string } };
  };
}

interface YouTubeSearchApiResponse {
  items?: YouTubeSearchApiItem[];
  error?: {
    errors?: Array<{ reason?: string; message?: string }>;
    message?: string;
  };
}

interface YouTubeDurationApiItem {
  id: string;
  contentDetails: { duration: string };
}

interface YouTubeDurationApiResponse {
  items?: YouTubeDurationApiItem[];
}

async function fetchDurationsByVideoId(
  videoIds: string[],
  apiKey: string,
): Promise<Map<string, number>> {
  if (videoIds.length === 0) return new Map();

  const url =
    `https://www.googleapis.com/youtube/v3/videos?part=contentDetails&id=${encodeURIComponent(videoIds.join(","))}` +
    `&key=${encodeURIComponent(apiKey)}`;

  const res = await fetch(url);
  if (!res.ok) {
    const json = (await res.json()) as {
      error?: { errors?: Array<{ reason?: string }>; message?: string };
    };
    const reason = json.error?.errors?.[0]?.reason;
    if (reason === "quotaExceeded") {
      throw new YouTubeQuotaError("YouTube API quota exceeded during duration fetch");
    }
    return new Map();
  }

  const json = (await res.json()) as YouTubeDurationApiResponse;
  const durations = new Map<string, number>();

  for (const item of json.items ?? []) {
    durations.set(item.id, parseISO8601Duration(item.contentDetails.duration));
  }

  return durations;
}

export async function searchYouTubeVideos(
  query: string,
  maxResults = 10,
): Promise<YouTubeSearchResult[]> {
  const trimmedQuery = query.trim();
  if (trimmedQuery.length < 2) {
    return [];
  }

  if (!getApiKey()) {
    throw new Error("YouTube search is unavailable: YOUTUBE_API_KEY is not configured");
  }

  return withKeyRotation(async (apiKey) => {
    const url =
      `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&videoEmbeddable=true` +
      `&maxResults=${Math.min(Math.max(maxResults, 1), 10)}` +
      `&q=${encodeURIComponent(trimmedQuery)}` +
      `&key=${encodeURIComponent(apiKey)}`;

    const res = await fetch(url);
    const json = (await res.json()) as YouTubeSearchApiResponse;

    if (!res.ok) {
      const reason = json.error?.errors?.[0]?.reason;
      if (reason === "quotaExceeded") {
        throw new YouTubeQuotaError(
          "YouTube search is temporarily unavailable: API quota exceeded",
        );
      }
      throw new Error(json.error?.message ?? "YouTube search failed");
    }

    const rawItems = json.items ?? [];
    const seen = new Set<string>();
    const items = rawItems.filter((item) => {
      const videoId = item.id?.videoId;
      if (!videoId || seen.has(videoId)) return false;
      seen.add(videoId);
      return true;
    });

    const ids = items.map((item) => item.id?.videoId).filter((id): id is string => Boolean(id));
    const durations = await fetchDurationsByVideoId(ids, apiKey);

    return items.map((item) => {
      const videoId = item.id?.videoId ?? "";
      const thumbnails = item.snippet.thumbnails;

      return {
        youtube_id: videoId,
        youtube_url: `https://www.youtube.com/watch?v=${videoId}`,
        title: item.snippet.title,
        thumbnail_url:
          thumbnails.medium?.url ?? thumbnails.high?.url ?? thumbnails.default?.url ?? "",
        channel: item.snippet.channelTitle,
        duration_seconds: durations.get(videoId) ?? null,
      };
    });
  }, isQuotaError);
}
