import type { VideoMetadata } from "./youtube.js";
import { getApiKey, parseISO8601Duration, withKeyRotation, YT_CATEGORIES } from "./youtube.js";

class YouTubeQuotaError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "YouTubeQuotaError";
  }
}

function isQuotaError(err: unknown): boolean {
  return err instanceof YouTubeQuotaError;
}

interface YouTubeDataApiItem {
  snippet: {
    title: string;
    thumbnails: { high?: { url: string }; medium?: { url: string }; default?: { url: string } };
    categoryId: string;
    tags?: string[];
  };
  contentDetails: { duration: string };
  status: { embeddable: boolean };
}

interface YouTubeDataApiResponse {
  items?: YouTubeDataApiItem[];
}

interface OEmbedResponse {
  title?: string;
  thumbnail_url?: string;
}

async function fetchViaDataApi(youtubeId: string, apiKey: string): Promise<VideoMetadata | null> {
  const url = `https://www.googleapis.com/youtube/v3/videos?id=${encodeURIComponent(youtubeId)}&part=snippet,contentDetails,status&key=${encodeURIComponent(apiKey)}`;

  const res = await fetch(url);
  if (!res.ok) {
    const json = (await res.json()) as {
      error?: { errors?: Array<{ reason?: string }>; message?: string };
    };
    const reason = json.error?.errors?.[0]?.reason;
    if (reason === "quotaExceeded") {
      throw new YouTubeQuotaError("YouTube Data API quota exceeded");
    }
    return null;
  }

  const json = (await res.json()) as YouTubeDataApiResponse;
  if (!json.items || json.items.length === 0) return null;

  const item = json.items[0];

  const thumbnails = item.snippet.thumbnails;
  const thumbnailUrl =
    thumbnails.high?.url ?? thumbnails.medium?.url ?? thumbnails.default?.url ?? "";

  return {
    title: item.snippet.title,
    thumbnail_url: thumbnailUrl,
    embeddable: item.status.embeddable,
    duration_seconds: parseISO8601Duration(item.contentDetails.duration),
    category: YT_CATEGORIES[item.snippet.categoryId] ?? null,
    tags: item.snippet.tags ?? [],
  };
}

async function fetchViaOEmbed(youtubeId: string): Promise<VideoMetadata | null> {
  const url = `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${youtubeId}`)}&format=json`;

  const res = await fetch(url);
  if (!res.ok) return null;

  const json = (await res.json()) as OEmbedResponse;
  if (!json.title || !json.thumbnail_url) return null;

  return {
    title: json.title,
    thumbnail_url: json.thumbnail_url,
    embeddable: null,
    duration_seconds: null,
    category: null,
    tags: [],
  };
}

export async function fetchVideoMetadata(youtubeId: string): Promise<VideoMetadata | null> {
  if (getApiKey()) {
    try {
      const result = await withKeyRotation(
        (apiKey) => fetchViaDataApi(youtubeId, apiKey),
        isQuotaError,
      );
      if (result) return result;
      // Video not found via Data API — try oEmbed as last resort
    } catch {
      // Data API failed (network, rate limit, etc.) — fall back to oEmbed
    }
  }

  return fetchViaOEmbed(youtubeId);
}
