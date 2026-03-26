import type { NowPlaying } from "@music-player/shared";
import { Play, Volume2, VolumeX } from "lucide-react";
import { type ReactNode, useCallback, useState } from "react";
import { useAudioStream } from "../hooks/useAudioStream.js";
import { youtubeThumbnail } from "../lib/youtube.js";
import { VinylDoodle } from "./doodles/index.js";

interface AudioPlayerProps {
  song: NowPlaying;
}

function formatTime(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export function AudioPlayer({ song }: AudioPlayerProps): ReactNode {
  const { streamState, currentTime, error, setVolume, startListening } = useAudioStream(song);
  const [volume, setVolumeState] = useState(0.8);
  const [isMuted, setIsMuted] = useState(false);

  const thumbnailUrl = song.thumbnail_url ?? youtubeThumbnail(song.youtube_id);

  const handleVolumeChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const newVolume = Number.parseFloat(e.target.value);
      setVolumeState(newVolume);
      setVolume(newVolume);
      if (newVolume > 0) setIsMuted(false);
    },
    [setVolume],
  );

  const toggleMute = useCallback(() => {
    if (isMuted) {
      setVolume(volume);
      setIsMuted(false);
    } else {
      setVolume(0);
      setIsMuted(true);
    }
  }, [isMuted, volume, setVolume]);

  const progress =
    song.duration_seconds && song.duration_seconds > 0
      ? Math.min(currentTime / song.duration_seconds, 1)
      : 0;

  const isPlaying = streamState === "playing";

  return (
    <div className="relative aspect-video w-full overflow-hidden rounded-xl bg-page-bg">
      {/* Thumbnail */}
      <img src={thumbnailUrl} alt={song.title} className="h-full w-full object-cover" />

      {/* Idle state — play button */}
      {streamState === "idle" && (
        <button
          type="button"
          onClick={startListening}
          className="absolute inset-0 flex cursor-pointer items-center justify-center bg-overlay transition-colors hover:bg-overlay/80"
        >
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-green-accent shadow-lg">
            <Play size={28} className="ml-1 text-page-bg" fill="currentColor" />
          </div>
        </button>
      )}

      {/* Buffering overlay */}
      {streamState === "buffering" && (
        <div className="absolute inset-0 flex items-center justify-center bg-overlay">
          <div className="flex flex-col items-center gap-2">
            <VinylDoodle className="h-8 w-8 text-text-primary" />
            <span className="text-xs text-text-secondary">Buffering...</span>
          </div>
        </div>
      )}

      {/* Error overlay */}
      {streamState === "error" && (
        <div className="absolute inset-0 flex items-center justify-center bg-overlay">
          <div className="flex flex-col items-center gap-2 px-4 text-center">
            <span className="text-sm font-medium text-red-accent">Playback Error</span>
            <span className="text-xs text-text-muted">{error}</span>
          </div>
        </div>
      )}

      {/* Bottom controls bar */}
      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-overlay to-transparent px-3 pb-2 pt-8">
        {/* Progress bar */}
        <div className="mb-2 h-1 w-full overflow-hidden rounded-full bg-border">
          <div
            className="h-full rounded-full bg-green-accent transition-all duration-300"
            style={{ width: `${progress * 100}%` }}
          />
        </div>

        {/* Time and volume */}
        <div className="flex items-center justify-between">
          <span className="text-xs-plus tabular-nums text-text-muted">
            {isPlaying ? formatTime(currentTime) : "0:00"}
            {song.duration_seconds ? ` / ${formatTime(song.duration_seconds)}` : ""}
          </span>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleMute}
              className="text-text-muted transition-colors hover:text-text-primary"
            >
              {isMuted || volume === 0 ? (
                <VolumeX className="h-4 w-4" />
              ) : (
                <Volume2 className="h-4 w-4" />
              )}
            </button>
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={isMuted ? 0 : volume}
              onChange={handleVolumeChange}
              className="h-1 w-16 cursor-pointer accent-green-accent"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
