import { Volume1, Volume2, VolumeX } from "lucide-react";
import type { ReactNode } from "react";
import { useCallback, useRef } from "react";

export { readStoredVolume } from "../lib/volume.js";

interface VolumeControlProps {
  volume: number;
  isMuted: boolean;
  onVolumeChange: (v: number) => void;
  onMuteToggle: () => void;
  disabled?: boolean;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function VolumeControl({
  volume,
  isMuted,
  onVolumeChange,
  onMuteToggle,
  disabled = false,
}: VolumeControlProps): ReactNode {
  const trackRef = useRef<HTMLDivElement>(null);
  const displayVolume = isMuted ? 0 : volume;
  const percent = Math.round(displayVolume * 100);

  const ratioFromPointer = useCallback((clientX: number): number => {
    if (!trackRef.current) return 0;
    const rect = trackRef.current.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    return clamp((clientX - rect.left) / rect.width, 0, 1);
  }, []);

  const commitVolume = useCallback(
    (clientX: number): void => {
      const ratio = ratioFromPointer(clientX);
      const stepped = Math.round(ratio * 20) / 20;
      onVolumeChange(stepped);
    },
    [ratioFromPointer, onVolumeChange],
  );

  const volumeIcon =
    isMuted || volume === 0 ? (
      <VolumeX size={16} />
    ) : volume < 0.5 ? (
      <Volume1 size={16} />
    ) : (
      <Volume2 size={16} />
    );

  return (
    <div data-demo-target="now-playing-volume" className="flex items-center gap-2.5">
      <button
        type="button"
        onClick={onMuteToggle}
        disabled={disabled}
        className={`shrink-0 cursor-pointer transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
          isMuted || volume === 0
            ? "text-red-accent hover:text-red-accent"
            : "text-green-accent hover:text-green-hover"
        }`}
        aria-label="Toggle mute"
      >
        {volumeIcon}
      </button>
      <div
        ref={trackRef}
        className={`relative h-1.5 w-24 rounded-full bg-surface-elevated ${
          disabled ? "cursor-not-allowed opacity-40" : "cursor-pointer"
        }`}
        onPointerDown={(e) => {
          if (disabled) return;
          e.preventDefault();
          e.currentTarget.setPointerCapture(e.pointerId);
          commitVolume(e.clientX);
        }}
        onPointerMove={(e) => {
          if (disabled) return;
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            commitVolume(e.clientX);
          }
        }}
        onPointerUp={(e) => {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }}
        tabIndex={disabled ? -1 : 0}
        role="slider"
        aria-label="Volume"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
      >
        <div
          className="h-full rounded-full bg-green-accent transition-all duration-75"
          style={{ width: `${percent}%` }}
        />
        <div
          className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-green-accent bg-page-bg transition-all duration-75"
          style={{ left: `${percent}%` }}
        />
      </div>
    </div>
  );
}
