export const VOLUME_STORAGE_KEY = "silentiumfm:volume";
export const LAST_NON_ZERO_VOLUME_STORAGE_KEY = "silentiumfm:volume:nonzero";
export const VOLUME_CHANGED_EVENT = "silentiumfm:volume-changed";

/**
 * Convert a linear slider position (0–1) to a perceptual gain value.
 * Uses a quadratic curve so the slider feels evenly loud across its range —
 * matching the approach used by Spotify and YouTube Music.
 *
 * Examples:
 *   sliderToGain(0)   = 0    (silence)
 *   sliderToGain(0.5) = 0.25 (sounds like ~50% volume to human ears)
 *   sliderToGain(1)   = 1    (full volume)
 */
export function sliderToGain(v: number): number {
  const clamped = Math.max(0, Math.min(1, v));
  return clamped * clamped;
}

function readFromStorage(key: string): number | null {
  if (typeof window === "undefined") return null;
  if (typeof window.localStorage?.getItem !== "function") return null;

  const stored = window.localStorage.getItem(key);
  if (!stored) return null;

  const parsed = Number.parseFloat(stored);
  if (!Number.isFinite(parsed)) return null;

  return Math.max(0, Math.min(1, parsed));
}

/** Read the current volume slider position from localStorage, or null if not set. */
export function readStoredVolume(): number | null {
  return readFromStorage(VOLUME_STORAGE_KEY);
}

/** Read the last non-zero volume slider position from localStorage, or null if not set. */
export function readStoredLastNonZeroVolume(): number | null {
  return readFromStorage(LAST_NON_ZERO_VOLUME_STORAGE_KEY);
}

function writeToStorage(key: string, value: number): void {
  if (typeof window === "undefined") return;
  if (typeof window.localStorage?.setItem !== "function") return;

  const clamped = Math.max(0, Math.min(1, value));
  window.localStorage.setItem(key, String(clamped));
}

export function persistStoredVolume(volume: number): void {
  writeToStorage(VOLUME_STORAGE_KEY, volume);
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(VOLUME_CHANGED_EVENT, { detail: { volume } }));
  }
}

export function persistStoredLastNonZeroVolume(volume: number): void {
  writeToStorage(LAST_NON_ZERO_VOLUME_STORAGE_KEY, volume);
}
