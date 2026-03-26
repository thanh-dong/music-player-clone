import type { UserPlaylist } from "@music-player/shared";
import { PLAYLIST_NAME_MAX_LENGTH } from "@music-player/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import {
  ArrowLeft,
  Ban,
  BookmarkPlus,
  Check,
  EllipsisVertical,
  Flag,
  Loader2,
  Plus,
  Trash2,
} from "lucide-react";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { getSongContainingPlaylists } from "../lib/user-playlists.js";
import { FlagModal } from "./FlagModal.js";
import { UnflagModal } from "./UnflagModal.js";

interface SongActionMenuProps {
  songId: number;
  songYoutubeId?: string;
  isAdmin: boolean;
  isOwnSong: boolean;
  userFlagged: boolean;
  onFlag: (songId: number, reason?: string) => void;
  onUnflag: (songId: number) => void;
  onRemove?: (songId: number) => void;
  onBlock?: (youtubeId: string, title: string) => void;
  songTitle?: string;
  playlists?: UserPlaylist[];
  onSaveToPlaylist?: (playlistId: number, youtubeId: string) => void;
  onCreatePlaylistAndSave?: (name: string, youtubeId: string) => void;
  isCreatingPlaylist?: boolean;
  onOpenChange?: (open: boolean) => void;
  hideRemoveOnDesktop?: boolean;
}

interface ButtonRect {
  top: number;
  bottom: number;
  right: number;
}

export function SongActionMenu({
  songId,
  songYoutubeId,
  isAdmin,
  isOwnSong,
  userFlagged,
  onFlag,
  onUnflag,
  onRemove,
  onBlock,
  songTitle = "",
  playlists,
  onSaveToPlaylist,
  onCreatePlaylistAndSave,
  isCreatingPlaylist = false,
  onOpenChange,
  hideRemoveOnDesktop = false,
}: SongActionMenuProps): ReactNode {
  const [open, setOpenRaw] = useState(false);
  const [openUpward, setOpenUpward] = useState(false);
  const [buttonRect, setButtonRect] = useState<ButtonRect | null>(null);
  const [showFlagModal, setShowFlagModal] = useState(false);
  const [view, setView] = useState<"menu" | "playlist-picker" | "create-playlist">("menu");
  const [newPlaylistName, setNewPlaylistName] = useState("");
  const [savedToPlaylistId, setSavedToPlaylistId] = useState<number | null>(null);
  const [createSuccess, setCreateSuccess] = useState(false);
  const queryClient = useQueryClient();

  // Fetch which playlists already contain this song (when picker is shown)
  const { data: containingPlaylistIds } = useQuery({
    queryKey: ["song-containing-playlists", songYoutubeId],
    queryFn: () => getSongContainingPlaylists({ data: { youtube_id: songYoutubeId ?? "" } }),
    enabled: view === "playlist-picker" && Boolean(songYoutubeId),
    staleTime: 10_000,
  });
  const containingSet = new Set(containingPlaylistIds ?? []);
  const menuRef = useRef<HTMLDivElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  const setOpen = useCallback(
    (value: boolean | ((prev: boolean) => boolean)): void => {
      setOpenRaw((prev) => {
        const next = typeof value === "function" ? value(prev) : value;
        if (next !== prev) {
          onOpenChange?.(next);
          if (!next) {
            setView("menu");
            setNewPlaylistName("");
            setSavedToPlaylistId(null);
            setCreateSuccess(false);
          }
        }
        return next;
      });
    },
    [onOpenChange],
  );

  const close = useCallback((): void => setOpen(false), [setOpen]);

  // Close on outside click (check both the trigger button area and the fixed dropdown)
  useEffect(() => {
    if (!open) return;
    function handleClickOutside(e: MouseEvent): void {
      const target = e.target as Node;
      const inMenu = menuRef.current?.contains(target) ?? false;
      const inDropdown = dropdownRef.current?.contains(target) ?? false;
      if (!inMenu && !inDropdown) {
        close();
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [open, close]);

  // Close when the scroll container scrolls (keeps menu in sync with position)
  useEffect(() => {
    if (!open) return;
    function handleScroll(): void {
      close();
    }
    window.addEventListener("scroll", handleScroll, true);
    return () => window.removeEventListener("scroll", handleScroll, true);
  }, [open, close]);

  function handleToggle(): void {
    if (!open && buttonRef.current) {
      const rect = buttonRef.current.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      setOpenUpward(spaceBelow < 180);
      setButtonRect({ top: rect.top, bottom: rect.bottom, right: rect.right });
    }
    setOpen((prev) => !prev);
  }

  function handleRemoveClick(): void {
    close();
    onRemove?.(songId);
  }

  function handleFlagClick(): void {
    close();
    setShowFlagModal(true);
  }

  function handleBlockClick(): void {
    close();
    if (songYoutubeId) onBlock?.(songYoutubeId, songTitle);
  }

  function handleFlagConfirm(reason?: string): void {
    setShowFlagModal(false);
    onFlag(songId, reason);
  }

  function handleUnflagConfirm(): void {
    setShowFlagModal(false);
    onUnflag(songId);
  }

  const showRemove = (isAdmin || isOwnSong) && onRemove;
  const showBlock = isAdmin && onBlock;
  const showFlag = !isOwnSong;
  const showSaveToPlaylist = Boolean(onSaveToPlaylist);

  // Fixed position: right-aligned to button, below or above based on space
  const dropdownStyle: React.CSSProperties = buttonRect
    ? {
        position: "fixed",
        right: window.innerWidth - buttonRect.right,
        ...(openUpward
          ? { bottom: window.innerHeight - buttonRect.top + 4 }
          : { top: buttonRect.bottom + 4 }),
        zIndex: 9999,
      }
    : {};

  return (
    <>
      <div ref={menuRef}>
        <button
          ref={buttonRef}
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            handleToggle();
          }}
          className="flex h-7 w-7 items-center justify-center rounded-md text-text-muted transition-colors hover:bg-surface-elevated"
          aria-label="Song actions"
        >
          <EllipsisVertical size={16} />
        </button>
      </div>

      {open &&
        buttonRect &&
        createPortal(
          // biome-ignore lint/a11y/noStaticElementInteractions: stopPropagation wrapper
          // biome-ignore lint/a11y/useKeyWithClickEvents: stopPropagation wrapper
          <div
            ref={dropdownRef}
            style={dropdownStyle}
            onClick={(e) => e.stopPropagation()}
            className="min-w-[160px] rounded-lg border border-border bg-surface-elevated shadow-lg"
          >
            {/* Triangle arrow pointing to the 3-dot button */}
            <span
              className={`absolute right-2 h-2 w-2 rotate-45 border-border bg-surface-elevated ${
                openUpward ? "bottom-[-5px] border-b border-r" : "top-[-5px] border-l border-t"
              }`}
            />
            <div className="relative overflow-hidden rounded-lg">
              {view === "create-playlist" ? (
                <>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setView("playlist-picker");
                      setNewPlaylistName("");
                    }}
                    className="flex w-full items-center gap-2 px-3 py-2 text-xs-plus font-medium text-text-muted transition-colors hover:bg-surface-hover border-b border-border"
                  >
                    <ArrowLeft size={13} />
                    Back
                  </button>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      if (
                        !newPlaylistName.trim() ||
                        isCreatingPlaylist ||
                        createSuccess ||
                        !songYoutubeId
                      )
                        return;
                      onCreatePlaylistAndSave?.(newPlaylistName.trim(), songYoutubeId);
                      setCreateSuccess(true);
                      // Invalidate membership + playlists cache
                      void queryClient.invalidateQueries({
                        queryKey: ["song-containing-playlists", songYoutubeId],
                      });
                      void queryClient.invalidateQueries({ queryKey: ["user-playlists"] });
                      setTimeout(() => close(), 800);
                    }}
                    className="p-3 flex flex-col gap-2"
                  >
                    <p className="text-xs font-medium text-text-muted">New playlist name</p>
                    <input
                      type="text"
                      value={newPlaylistName}
                      onChange={(e) => setNewPlaylistName(e.target.value)}
                      onClick={(e) => e.stopPropagation()}
                      maxLength={PLAYLIST_NAME_MAX_LENGTH}
                      placeholder="My playlist"
                      // biome-ignore lint/a11y/noAutofocus: inline create form needs immediate focus
                      autoFocus
                      className="w-full rounded-md border border-border bg-surface px-2.5 py-1.5 text-xs text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-1 focus:ring-accent-primary"
                    />
                    <button
                      type="submit"
                      disabled={!newPlaylistName.trim() || isCreatingPlaylist || createSuccess}
                      className={`flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium disabled:opacity-80 transition-colors ${
                        createSuccess
                          ? "bg-green-accent/20 text-green-accent"
                          : "bg-accent-primary text-white"
                      }`}
                    >
                      {createSuccess ? (
                        <motion.span
                          initial={{ scale: 0, opacity: 0 }}
                          animate={{ scale: 1, opacity: 1 }}
                          transition={{ duration: 0.25, ease: "easeOut" }}
                          className="flex items-center gap-1"
                        >
                          <Check size={12} strokeWidth={3} />
                          Saved!
                        </motion.span>
                      ) : isCreatingPlaylist ? (
                        <>
                          <Loader2 size={12} className="animate-spin" />
                          Creating…
                        </>
                      ) : (
                        <>
                          <Plus size={12} />
                          Create & Save
                        </>
                      )}
                    </button>
                  </form>
                </>
              ) : view === "playlist-picker" ? (
                <>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setView("menu");
                    }}
                    className="flex w-full items-center gap-2 px-3 py-2 text-xs-plus font-medium text-text-muted transition-colors hover:bg-surface-hover border-b border-border"
                  >
                    <ArrowLeft size={13} />
                    Back
                  </button>
                  <p className="px-3 py-1.5 text-xs font-medium text-text-muted">
                    Save to playlist
                  </p>
                  {onCreatePlaylistAndSave && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setView("create-playlist");
                      }}
                      className="flex w-full items-center gap-2.5 px-3 py-2.5 text-xs-plus font-medium text-accent-primary transition-colors hover:bg-surface-hover border-b border-border"
                    >
                      <Plus size={14} />
                      New playlist
                    </button>
                  )}
                  {playlists === undefined ? (
                    <p className="px-3 py-2 text-xs text-text-muted">Loading...</p>
                  ) : playlists.length === 0 ? (
                    <p className="px-3 py-2 text-xs text-text-muted">No playlists yet</p>
                  ) : (
                    playlists.map((playlist) => {
                      const alreadyAdded = containingSet.has(playlist.id);
                      const justSaved = savedToPlaylistId === playlist.id;
                      return (
                        <button
                          key={playlist.id}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (alreadyAdded || justSaved || !songYoutubeId) return;
                            onSaveToPlaylist?.(playlist.id, songYoutubeId);
                            setSavedToPlaylistId(playlist.id);
                            // Invalidate caches so checkmark, song_count, and cover update
                            void queryClient.invalidateQueries({
                              queryKey: ["song-containing-playlists", songYoutubeId],
                            });
                            void queryClient.invalidateQueries({ queryKey: ["user-playlists"] });
                            setTimeout(() => close(), 800);
                          }}
                          className={`flex w-full items-center justify-between px-3 py-2.5 text-xs-plus font-medium transition-colors ${
                            alreadyAdded || justSaved
                              ? "text-text-muted cursor-default"
                              : "text-text-secondary hover:bg-surface-hover"
                          }`}
                        >
                          <span className="flex items-center gap-2.5 min-w-0 truncate">
                            {playlist.name}
                          </span>
                          {alreadyAdded && !justSaved && (
                            <Check size={14} className="shrink-0 text-green-accent" />
                          )}
                          {justSaved && (
                            <motion.span
                              initial={{ scale: 0, opacity: 0 }}
                              animate={{ scale: 1, opacity: 1 }}
                              transition={{ duration: 0.25, ease: "easeOut" }}
                              className="flex items-center gap-1 shrink-0 text-green-accent"
                            >
                              <Check size={14} strokeWidth={3} />
                              <span className="text-xs font-semibold">Saved!</span>
                            </motion.span>
                          )}
                        </button>
                      );
                    })
                  )}
                </>
              ) : (
                <>
                  {showRemove && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleRemoveClick();
                      }}
                      className={`flex w-full items-center gap-2.5 px-3 py-2.5 text-xs-plus font-medium text-red-accent transition-colors hover:bg-red-accent/10 ${hideRemoveOnDesktop ? "sm:hidden" : ""}`}
                    >
                      <Trash2 size={14} />
                      Remove
                    </button>
                  )}
                  {showFlag && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleFlagClick();
                      }}
                      className={`flex w-full items-center gap-2.5 px-3 py-2.5 text-xs-plus font-medium transition-colors ${
                        userFlagged
                          ? "text-red-accent hover:bg-red-accent/10"
                          : "text-yellow-accent hover:bg-yellow-accent/10"
                      }`}
                    >
                      <Flag size={14} />
                      {userFlagged ? "Unflag" : "Flag"}
                    </button>
                  )}
                  {showBlock && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleBlockClick();
                      }}
                      className="flex w-full items-center gap-2.5 px-3 py-2.5 text-xs-plus font-medium text-orange-accent transition-colors hover:bg-orange-accent/10"
                    >
                      <Ban size={14} />
                      Block
                    </button>
                  )}
                  {showSaveToPlaylist && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setView("playlist-picker");
                      }}
                      className="flex w-full items-center gap-2.5 px-3 py-2.5 text-xs-plus font-medium text-text-secondary transition-colors hover:bg-surface-hover"
                    >
                      <BookmarkPlus size={14} />
                      Save to playlist
                    </button>
                  )}
                </>
              )}
            </div>
          </div>,
          document.body,
        )}

      {showFlagModal && !userFlagged && (
        <FlagModal onConfirm={handleFlagConfirm} onCancel={() => setShowFlagModal(false)} />
      )}
      {showFlagModal && userFlagged && (
        <UnflagModal onConfirm={handleUnflagConfirm} onCancel={() => setShowFlagModal(false)} />
      )}
    </>
  );
}
