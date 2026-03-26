const YOUTUBE_ID_REGEX =
  /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([A-Za-z0-9_-]{11})/;

export function extractYoutubeId(value: string): string | null {
  const match = value.match(YOUTUBE_ID_REGEX);
  return match?.[1] ?? null;
}

export function normalizeYoutubeUrl(value: string): string | null {
  const id = extractYoutubeId(value);
  if (!id) return null;
  return `https://www.youtube.com/watch?v=${id}`;
}
