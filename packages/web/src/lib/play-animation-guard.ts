/**
 * Lightweight guard that prevents socket-triggered refetches from
 * interrupting the framer-motion layout animation after an optimistic
 * song switch.
 *
 * Usage:
 * - Call `markPlayAnimationActive()` in the play controller's onMutate
 * - Check `isPlayAnimationActive()` in the socket handler before invalidating
 */

let activeUntil = 0;

/** Mark that a play animation is in progress for the next `durationMs`. */
export function markPlayAnimationActive(durationMs = 600): void {
  activeUntil = Date.now() + durationMs;
}

/** Returns true while the layout animation is expected to be running. */
export function isPlayAnimationActive(): boolean {
  return Date.now() < activeUntil;
}
