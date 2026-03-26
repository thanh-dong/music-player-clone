import { Ban, X } from "lucide-react";
import type { FormEvent, ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import { previewSong } from "../../lib/songs.js";
import { ShieldDoodle, VinylDoodle } from "../doodles/index.js";

function toYoutubeUrl(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  // Already a valid-looking URL
  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) return trimmed;
  // Raw 11-char YouTube ID
  if (/^[A-Za-z0-9_-]{11}$/.test(trimmed)) {
    return `https://www.youtube.com/watch?v=${trimmed}`;
  }
  return null;
}

export interface BlockSongModalProps {
  onClose: () => void;
  onBlock: (youtubeId: string, title: string, reason?: string) => void;
  isPending: boolean;
}

export function BlockSongModal({ onClose, onBlock, isPending }: BlockSongModalProps): ReactNode {
  const [urlOrId, setUrlOrId] = useState("");
  const [title, setTitle] = useState("");
  const [reason, setReason] = useState("");
  const [thumbnail, setThumbnail] = useState<string | null>(null);
  const [isFetchingPreview, setIsFetchingPreview] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);

    const url = toYoutubeUrl(urlOrId);
    if (!url) {
      setThumbnail(null);
      setPreviewError(null);
      setTitle("");
      return () => {
        if (debounceRef.current) clearTimeout(debounceRef.current);
      };
    }

    debounceRef.current = setTimeout(async () => {
      setIsFetchingPreview(true);
      setPreviewError(null);
      try {
        const preview = await previewSong({ data: { youtube_url: url } });
        setTitle(preview.title);
        setThumbnail(preview.thumbnail_url);
      } catch {
        setPreviewError("Could not fetch video info. Check the URL and try again.");
        setThumbnail(null);
      } finally {
        setIsFetchingPreview(false);
      }
    }, 300);

    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [urlOrId]);

  function extractYoutubeId(input: string): string {
    const urlMatch = input.match(
      /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([A-Za-z0-9_-]{11})/,
    );
    if (urlMatch) return urlMatch[1];
    if (/^[A-Za-z0-9_-]{11}$/.test(input.trim())) return input.trim();
    return input.trim();
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const youtubeId = extractYoutubeId(urlOrId);
    if (!youtubeId || !title.trim()) return;
    onBlock(youtubeId, title.trim(), reason.trim() || undefined);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="block-song-modal-title"
      data-demo-target="blacklist-block-modal"
    >
      <div className="mx-4 flex w-full max-w-[480px] flex-col gap-4 rounded-xl bg-surface p-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <ShieldDoodle className="h-10 w-10 text-accent-primary/70" />
            <h2
              id="block-song-modal-title"
              className="font-jakarta text-lg font-bold text-text-primary"
            >
              Block Song
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="cursor-pointer text-text-muted hover:text-text-primary"
          >
            <X size={18} />
          </button>
        </div>

        {/* Thumbnail preview */}
        {thumbnail && (
          <img
            src={thumbnail}
            alt="Video thumbnail"
            className="h-17 w-[120px] self-center rounded-md object-cover"
          />
        )}

        <form onSubmit={handleSubmit} className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="block-song-url"
              className="text-sm-plus font-medium text-text-secondary"
            >
              YouTube URL or ID
            </label>
            <input
              id="block-song-url"
              type="text"
              value={urlOrId}
              onChange={(e) => setUrlOrId(e.target.value)}
              placeholder="https://youtube.com/watch?v=... or dQw4w9WgXcQ"
              className="rounded-lg bg-surface-elevated px-3 py-2 text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-1 focus:ring-red-accent"
              required
            />
            {previewError && <span className="text-xs-plus text-red-accent">{previewError}</span>}
          </div>
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="block-song-title"
              className="text-sm-plus font-medium text-text-secondary"
            >
              Song Title
              {isFetchingPreview && (
                <VinylDoodle className="ml-1.5 inline h-3 w-3 text-text-muted" />
              )}
            </label>
            <input
              id="block-song-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Song title"
              className="rounded-lg bg-surface-elevated px-3 py-2 text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-1 focus:ring-red-accent"
              required
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="block-song-reason"
              className="text-sm-plus font-medium text-text-secondary"
            >
              Reason (optional)
            </label>
            <textarea
              id="block-song-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Why is this song being blocked?"
              rows={2}
              className="resize-none rounded-lg bg-surface-elevated px-3 py-2 text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-1 focus:ring-red-accent"
            />
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer rounded-lg bg-surface-elevated px-4 py-2 text-sm-plus font-medium text-text-secondary hover:text-text-primary"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isPending}
              data-demo-target="blacklist-block-submit"
              className="flex cursor-pointer items-center gap-2 rounded-lg bg-red-accent px-4 py-2 text-sm-plus font-semibold text-text-primary transition-all duration-200 hover:brightness-110 disabled:opacity-50"
            >
              <Ban size={14} />
              {isPending ? "Blocking..." : "Block Song"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
