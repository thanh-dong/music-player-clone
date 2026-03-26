import type { ReactNode } from "react";
import { useState } from "react";
import { Toggle } from "../Toggle.js";

export interface GenreToggleProps {
  genre: string;
  isBlocked: boolean;
  onToggle: (genre: string, blocked: boolean) => void;
  isPending: boolean;
}

export function GenreToggle({
  genre,
  isBlocked,
  onToggle,
  isPending,
}: GenreToggleProps): ReactNode {
  return (
    <div className="flex items-center justify-between rounded-lg bg-surface-elevated px-4 py-3">
      <span className="text-sm font-medium text-text-primary">{genre}</span>
      <Toggle
        checked={!isBlocked}
        onChange={() => onToggle(genre, !isBlocked)}
        disabled={isPending}
        label={`${isBlocked ? "Unblock" : "Block"} ${genre}`}
      />
    </div>
  );
}

export interface YouTubeThumbnailProps {
  youtubeId: string;
}

export function YouTubeThumbnail({ youtubeId }: YouTubeThumbnailProps): ReactNode {
  const [imgError, setImgError] = useState(false);

  if (imgError) {
    return <div className="h-10 w-10 shrink-0 rounded-md bg-surface-hover" />;
  }

  return (
    <img
      src={`https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg`}
      alt=""
      className="h-10 w-10 shrink-0 rounded-md object-cover"
      onError={() => setImgError(true)}
    />
  );
}
