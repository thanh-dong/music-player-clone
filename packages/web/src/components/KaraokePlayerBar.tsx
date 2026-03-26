import type { NowPlaying } from "@music-player/shared";
import { Video } from "lucide-react";
import type React from "react";

interface KaraokePlayerBarProps {
  song: NowPlaying;
  showOverlay: boolean;
  onToggleOverlay: () => void;
}

/**
 * Center section of NowPlayingBar during karaoke mode.
 * Just the circular thumbnail button — progress bar lives inside the video overlay.
 */
export function KaraokePlayerBar({
  song,
  showOverlay,
  onToggleOverlay,
}: KaraokePlayerBarProps): React.ReactNode {
  const thumbnail =
    song.thumbnail_url ?? `https://img.youtube.com/vi/${song.youtube_id}/mqdefault.jpg`;

  return (
    <button
      type="button"
      onClick={onToggleOverlay}
      className={`relative flex h-9 w-9 cursor-pointer items-center justify-center overflow-hidden rounded-full ring-offset-surface transition-all hover:opacity-90 ${
        showOverlay ? "ring-2 ring-purple-400 ring-offset-1" : "opacity-80"
      }`}
      aria-label={showOverlay ? "Hide video" : "Watch video"}
    >
      <img src={thumbnail} alt={song.title} className="h-full w-full object-cover" />
      <div className="absolute inset-0 flex items-center justify-center bg-black/50">
        <Video size={13} className="text-white" />
      </div>
    </button>
  );
}
