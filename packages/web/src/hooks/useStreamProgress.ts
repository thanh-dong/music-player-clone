import { useCallback, useEffect, useRef, useState } from "react";

interface UseStreamProgressReturn {
  currentTime: number;
  progress: number;
  setCurrentTime: (time: number) => void;
}

/**
 * Tracks playback progress based on server-side startedAt timestamp.
 * Ticks every 250ms while playing, pauses when stream is paused or not playing.
 * The parent can override currentTime via setCurrentTime (e.g. on seek or song change).
 */
export function useStreamProgress(
  startedAtMs: number | null,
  durationSeconds: number | null,
  isPlaying: boolean,
  isPaused: boolean,
  pausedAtSeconds: number | null,
): UseStreamProgressReturn {
  const [currentTime, setCurrentTime] = useState(0);
  const progressIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (progressIntervalRef.current) {
      clearInterval(progressIntervalRef.current);
      progressIntervalRef.current = null;
    }

    if (isPaused && typeof pausedAtSeconds === "number") {
      setCurrentTime(pausedAtSeconds);
      return;
    }

    if (!startedAtMs || !isPlaying) {
      return;
    }

    const update = (): void => {
      const elapsedSeconds = Math.max(0, (Date.now() - startedAtMs) / 1000);
      if (durationSeconds && durationSeconds > 0) {
        setCurrentTime(Math.min(elapsedSeconds, durationSeconds));
        return;
      }
      setCurrentTime(elapsedSeconds);
    };
    update();
    progressIntervalRef.current = setInterval(update, 250);

    return () => {
      if (progressIntervalRef.current) {
        clearInterval(progressIntervalRef.current);
        progressIntervalRef.current = null;
      }
    };
  }, [startedAtMs, durationSeconds, isPlaying, isPaused, pausedAtSeconds]);

  // External setter: clears the running timer so parent resets
  // (song change, seek, audio:finished) aren't overwritten by a stale tick.
  const externalSetCurrentTime = useCallback((time: number) => {
    if (progressIntervalRef.current) {
      clearInterval(progressIntervalRef.current);
      progressIntervalRef.current = null;
    }
    setCurrentTime(time);
  }, []);

  const progress =
    durationSeconds && durationSeconds > 0 ? Math.min(currentTime / durationSeconds, 1) : 0;

  return { currentTime, progress, setCurrentTime: externalSetCurrentTime };
}
