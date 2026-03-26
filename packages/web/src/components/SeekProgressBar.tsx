import type { ReactNode } from "react";
import { useCallback, useEffect, useRef, useState } from "react";

interface SeekProgressBarProps {
  trackKey: string | null;
  progress: number;
  currentTime: number;
  duration: number;
  isAdmin: boolean;
  onSeek: (seconds: number) => void;
  isLoading: boolean;
  isDisabled?: boolean;
  fullWidth?: boolean;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function formatTime(seconds: number): string {
  const safe = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
  const m = Math.floor(safe / 60);
  const s = Math.floor(safe % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function SeekProgressBar({
  trackKey,
  progress,
  currentTime,
  duration,
  isAdmin,
  onSeek,
  isLoading,
  isDisabled = false,
  fullWidth = false,
}: SeekProgressBarProps): ReactNode {
  const barRef = useRef<HTMLDivElement | null>(null);
  const [hoverRatio, setHoverRatio] = useState<number | null>(null);
  const [dragRatio, setDragRatio] = useState<number | null>(null);
  const [pendingSeekRatio, setPendingSeekRatio] = useState<number | null>(null);

  const hasDuration = duration > 0;
  const canSeek = isAdmin && hasDuration && !isLoading && !isDisabled;

  const ratioFromClientX = useCallback((clientX: number): number | null => {
    if (!barRef.current) return null;
    const rect = barRef.current.getBoundingClientRect();
    if (rect.width <= 0) return null;
    return clamp((clientX - rect.left) / rect.width, 0, 1);
  }, []);

  const commitSeek = useCallback(
    (ratio: number | null): void => {
      if (!canSeek || ratio === null) return;
      setPendingSeekRatio(ratio);
      const seconds = clamp(Number((ratio * duration).toFixed(2)), 0, duration);
      onSeek(seconds);
    },
    [canSeek, duration, onSeek],
  );

  useEffect(() => {
    void trackKey;
    setPendingSeekRatio(null);
    setDragRatio(null);
    setHoverRatio(null);
  }, [trackKey]);

  useEffect(() => {
    if (pendingSeekRatio === null || !hasDuration) return;

    const pendingSeconds = pendingSeekRatio * duration;
    if (Math.abs(currentTime - pendingSeconds) <= 1) {
      setPendingSeekRatio(null);
      return;
    }

    const timeout = setTimeout(() => {
      setPendingSeekRatio(null);
    }, 8000);

    return () => clearTimeout(timeout);
  }, [pendingSeekRatio, hasDuration, duration, currentTime]);

  const visualRatio = clamp(dragRatio ?? pendingSeekRatio ?? progress, 0, 1);
  const displayTime =
    dragRatio !== null && hasDuration
      ? dragRatio * duration
      : pendingSeekRatio !== null && hasDuration
        ? pendingSeekRatio * duration
        : currentTime;
  const hoverTime = hoverRatio !== null && hasDuration ? hoverRatio * duration : 0;

  return (
    <div className="flex items-center gap-2">
      <span className="font-mono text-xs-tight text-text-muted">{formatTime(displayTime)}</span>
      <div
        ref={barRef}
        className={`relative ${fullWidth ? "w-full" : "w-[320px]"} overflow-hidden rounded-full bg-surface-elevated ${
          isAdmin ? "h-2" : "h-1"
        } ${canSeek ? "cursor-pointer" : "cursor-default"} ${isLoading ? "animate-pulse" : ""}`}
        onPointerMove={(event) => {
          if (!canSeek) return;
          const ratio = ratioFromClientX(event.clientX);
          if (ratio === null) return;
          setHoverRatio(ratio);
          if (dragRatio !== null) {
            setDragRatio(ratio);
          }
        }}
        onPointerLeave={() => {
          if (dragRatio === null) {
            setHoverRatio(null);
          }
        }}
        onPointerDown={(event) => {
          if (!canSeek) return;
          const ratio = ratioFromClientX(event.clientX);
          if (ratio === null) return;
          event.preventDefault();
          event.currentTarget.setPointerCapture(event.pointerId);
          setDragRatio(ratio);
          setHoverRatio(ratio);
        }}
        onPointerUp={(event) => {
          if (!canSeek) return;
          const ratio = ratioFromClientX(event.clientX) ?? dragRatio;
          event.currentTarget.releasePointerCapture(event.pointerId);
          setDragRatio(null);
          commitSeek(ratio);
        }}
        onPointerCancel={() => {
          setDragRatio(null);
          setHoverRatio(null);
        }}
      >
        <div
          className="h-full rounded-full bg-green-accent transition-all duration-150"
          style={{ width: `${visualRatio * 100}%` }}
        />

        {isAdmin && hoverRatio !== null && (
          <>
            <div
              className="pointer-events-none absolute top-0 h-full w-[2px] bg-white/80"
              style={{ left: `${hoverRatio * 100}%`, transform: "translateX(-50%)" }}
            />
            <div
              className="pointer-events-none absolute -top-7 -translate-x-1/2 rounded bg-page-bg/95 px-1.5 py-0.5 font-mono text-xs-tight text-text-primary"
              style={{ left: `${hoverRatio * 100}%` }}
            >
              {formatTime(hoverTime)}
            </div>
          </>
        )}
      </div>
      <span className="font-mono text-xs-tight text-text-muted">{formatTime(duration)}</span>
    </div>
  );
}
