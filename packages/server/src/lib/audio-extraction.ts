import {
  YT_DLP_EXTRACTION_MAX_RETRIES,
  YT_DLP_EXTRACTION_RETRY_DELAY_MS,
} from "@music-player/shared";
import { broadcastCookiesExpired } from "./broadcast.js";
import { cookiesFileExists, markCookiesExpired } from "./cookie-manager.js";
import { extractAudioUrl } from "./yt-dlp.js";

/** Patterns in yt-dlp stderr that indicate the video will never be extractable. */
const NON_TRANSIENT_PATTERNS = [
  "not available",
  "unavailable",
  "private video",
  "has been removed",
  "confirm your age",
  "requires payment",
  "copyright",
];

export function isTransientError(error: Error): boolean {
  const msg = error.message.toLowerCase();
  return !NON_TRANSIENT_PATTERNS.some((pattern) => msg.includes(pattern));
}

/**
 * Extract audio URL with retry. During auto-advance, yt-dlp can receive
 * a stale SIGTERM (exit 143) from OS-level process cleanup. Retrying
 * after a short delay resolves this reliably.
 *
 * Non-transient errors (video unavailable, private, removed, etc.) skip
 * retries since the video will never become extractable.
 */
export async function extractWithRetry(youtubeId: string): Promise<{ url: string }> {
  let lastError: Error | null = null;

  for (let attempt = 0; attempt <= YT_DLP_EXTRACTION_MAX_RETRIES; attempt++) {
    try {
      return await extractAudioUrl(youtubeId);
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));

      if (!isTransientError(lastError)) {
        console.log(`[stream] Non-retryable yt-dlp error for ${youtubeId}: ${lastError.message}`);
        break;
      }

      if (attempt < YT_DLP_EXTRACTION_MAX_RETRIES) {
        console.log(
          `[stream] yt-dlp extraction failed for ${youtubeId} (attempt ${attempt + 1}/${YT_DLP_EXTRACTION_MAX_RETRIES + 1}), retrying in ${YT_DLP_EXTRACTION_RETRY_DELAY_MS}ms...`,
        );
        await new Promise((resolve) => setTimeout(resolve, YT_DLP_EXTRACTION_RETRY_DELAY_MS));
      }
    }
  }

  // If all retries failed and cookies are active, try without cookies as fallback
  if (cookiesFileExists()) {
    try {
      console.log(`[stream] Retrying ${youtubeId} without cookies (fallback)`);
      const result = await extractAudioUrl(youtubeId, { skipCookies: true });
      // No-cookies attempt succeeded — cookies are likely expired
      console.log(
        `[stream] No-cookies fallback succeeded for ${youtubeId}, marking cookies expired`,
      );
      markCookiesExpired();
      broadcastCookiesExpired();
      return result;
    } catch {
      // No-cookies also failed — throw the original error
    }
  }

  throw lastError ?? new Error("yt-dlp extraction failed");
}
