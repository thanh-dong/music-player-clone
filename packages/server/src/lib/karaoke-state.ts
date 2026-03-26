/**
 * Karaoke mode flag — extracted into its own module to avoid circular deps.
 * video-streaming.ts sets it; io.ts reads it on new connections.
 */

let karaokeMode = false;

export function isKaraokeModeActive(): boolean {
  return karaokeMode;
}

export function setKaraokeMode(active: boolean): void {
  karaokeMode = active;
}
