/**
 * Compute the expected playback position based on server clock.
 * Used for late-join seek and manual sync button.
 */
export function computeExpectedPosition(startedAtMs: number, nowMs: number = Date.now()): number {
  return Math.max(0, (nowMs - startedAtMs) / 1000);
}
