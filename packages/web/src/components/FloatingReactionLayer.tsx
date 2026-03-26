import type { ReactionGroup, ReactionsUpdatedPayload } from "@music-player/shared";
import { SocketEvent } from "@music-player/shared";
import type { ReactNode } from "react";
import { memo, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { socket } from "../lib/socket.js";

interface FloatingReactionLayerProps {
  nowPlayingSongId: number | null;
  initialReactions?: ReactionGroup[];
  currentUserId?: string | null;
}

/**
 * Imperatively spawn a floating emoji — zero React re-renders.
 * All style writes happen on the detached element BEFORE appendChild
 * so the browser batches the style calculation into a single reflow.
 */
function spawnFloatingEmoji(container: HTMLDivElement, emoji: string): void {
  const el = document.createElement("div");
  // Set all properties on the detached element first (no reflow)
  el.className = "floating-reaction pointer-events-none fixed bottom-0 text-2xl sm:text-3xl";
  el.textContent = emoji;
  // Use cssText for a single style parse instead of individual property writes
  const left = 10 + Math.random() * 80;
  const drift = (Math.random() - 0.5) * 60;
  el.style.cssText = `left:${left}%;--drift:${drift}px`;
  el.addEventListener("animationend", () => el.remove(), { once: true });
  // Single DOM mutation triggers one reflow
  container.appendChild(el);
}

/**
 * Dispatch from anywhere to trigger a local floating emoji.
 * Used when the current user reacts (no need to wait for socket roundtrip).
 */
export function emitLocalReaction(songId: number, emoji: string): void {
  window.dispatchEvent(new CustomEvent("local-reaction", { detail: { songId, emoji } }));
}

// Track recently fired local reactions to deduplicate against socket echoes
const recentLocalReactions = new Set<string>();

export const FloatingReactionLayer = memo(function FloatingReactionLayer({
  nowPlayingSongId,
  initialReactions = [],
  currentUserId = null,
}: FloatingReactionLayerProps): ReactNode {
  const containerRef = useRef<HTMLDivElement>(null);
  const prevSongIdRef = useRef<number | null>(null);
  const songIdRef = useRef<number | null>(nowPlayingSongId);
  songIdRef.current = nowPlayingSongId;
  const userIdRef = useRef<string | null>(currentUserId);
  userIdRef.current = currentUserId;
  const reactionsRef = useRef<ReactionGroup[]>(initialReactions);
  reactionsRef.current = initialReactions;

  // Burst existing reactions when a new song starts playing (staggered to avoid paint spikes)
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    if (nowPlayingSongId === null) {
      prevSongIdRef.current = null;
      return;
    }
    if (nowPlayingSongId === prevSongIdRef.current) return;
    prevSongIdRef.current = nowPlayingSongId;

    container.replaceChildren();

    // Collect emojis to spawn (max 8, 1 per reaction type)
    const reactions = reactionsRef.current;
    if (reactions.length === 0) return;

    const emojis: string[] = [];
    for (const group of reactions) {
      emojis.push(group.emoji);
      if (emojis.length >= 8) break;
    }

    // Stagger spawns: one emoji every 120ms starting after 500ms.
    // The 500ms delay lets the framer-motion layout animation (300ms)
    // finish before we start adding DOM elements that could cause reflow.
    const timers: ReturnType<typeof setTimeout>[] = [];
    for (let i = 0; i < emojis.length; i++) {
      timers.push(
        setTimeout(
          () => {
            spawnFloatingEmoji(container, emojis[i]);
          },
          500 + i * 120,
        ),
      );
    }

    return () => {
      for (const t of timers) clearTimeout(t);
    };
  }, [nowPlayingSongId]);

  // Live reactions from socket (other users only — skip own echoes)
  useEffect(() => {
    function handleReactionsUpdated(payload: ReactionsUpdatedPayload): void {
      if (payload.song_id !== songIdRef.current) return;
      if (payload.changed.action !== "added") return;
      if (!containerRef.current) return;

      // Skip if this is an echo of our own local reaction
      if (payload.changed.user_id === userIdRef.current) {
        const key = `${payload.song_id}:${payload.changed.emoji}`;
        if (recentLocalReactions.has(key)) {
          recentLocalReactions.delete(key);
          return;
        }
      }

      spawnFloatingEmoji(containerRef.current, payload.changed.emoji);
    }

    socket.on(SocketEvent.REACTIONS_UPDATED, handleReactionsUpdated);
    return () => {
      socket.off(SocketEvent.REACTIONS_UPDATED, handleReactionsUpdated);
    };
  }, []);

  // Local reactions from the current user (instant, no socket roundtrip)
  // Floats for ANY song the user reacts to, not just now-playing
  useEffect(() => {
    function handleLocalReaction(e: Event): void {
      const { songId, emoji } = (e as CustomEvent).detail;
      if (!containerRef.current) return;

      // Mark as local so the socket echo is skipped
      recentLocalReactions.add(`${songId}:${emoji}`);
      setTimeout(() => recentLocalReactions.delete(`${songId}:${emoji}`), 3000);

      spawnFloatingEmoji(containerRef.current, emoji);
    }

    window.addEventListener("local-reaction", handleLocalReaction);
    return () => {
      window.removeEventListener("local-reaction", handleLocalReaction);
    };
  }, []);

  return createPortal(
    <div ref={containerRef} className="pointer-events-none fixed inset-0 z-[90] overflow-hidden" />,
    document.body,
  );
});
