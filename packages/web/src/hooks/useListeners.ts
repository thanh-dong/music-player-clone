import type { ListenerInfo } from "@music-player/shared";
import { SocketEvent } from "@music-player/shared";
import { useEffect, useRef } from "react";
import { socket } from "../lib/socket.js";

interface UseListenersOptions {
  /** Current audio stream state from useAudioStream */
  streamState: "idle" | "buffering" | "playing" | "paused" | "error";
  /** Current user info to send when joining */
  user: ListenerInfo | null;
  /** Whether in demo mode (skip listener tracking) */
  isDemo: boolean;
  /** Whether a song is currently playing (false = broadcast stopped, not a song transition) */
  nowPlaying: boolean;
  /** Whether the user is actively watching karaoke video (counts as "playing" for listener tracking) */
  karaokeActive?: boolean;
}

// Short debounce for join and for definitive non-playing states (idle/paused/error)
const DEBOUNCE_MS = 2000;
// Long debounce when buffering while already joined.
// Covers slow yt-dlp song transitions (audio:finished → audio:ready gap) so the
// jamming list doesn't briefly hit 0 during auto-advance.
// If buffering resolves to "playing", the effect re-runs and cancels this timer.
// If buffering never resolves (e.g. admin stopped and HTTP connection stays open),
// the leave fires after 30s — acceptable UX for a stopped broadcast.
const BUFFERING_LEAVE_DEBOUNCE_MS = 30000;

function getIdentityKey(listener: ListenerInfo): string {
  return `${listener.slack_id}|${listener.display_name}|${listener.avatar_url ?? ""}`;
}

/**
 * Handles join/leave emission based on streamState.
 * Listener list is read from the shared listener-store via useListenerList().
 *
 * Leave debounce strategy:
 *   - "playing" or "buffering" → join (if not already joined)
 *   - "playing" while joined → cancel any pending leave timer (transition resolved)
 *   - "buffering" while joined → 30s leave safety timer (cancelled if playing resumes)
 *   - "idle" / "paused" / "error" → 2s leave debounce
 */
export function useListeners({
  streamState,
  user,
  isDemo,
  nowPlaying,
  karaokeActive = false,
}: UseListenersOptions): void {
  const isJoinedRef = useRef(false);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const joinedIdentityRef = useRef<string | null>(null);

  // Treat karaoke video watchers as "playing" for listener tracking
  const effectiveState = karaokeActive ? "playing" : streamState;

  // Emit join/leave based on effectiveState
  useEffect(() => {
    if (isDemo || !user) return;

    // Cancel any pending debounce timer on every state change.
    // This ensures a buffering→playing transition cancels a pending leave timer.
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }

    if (effectiveState === "playing" || effectiveState === "buffering") {
      if (!isJoinedRef.current) {
        // Not yet joined — start join debounce
        debounceTimerRef.current = setTimeout(() => {
          debounceTimerRef.current = null;
          if (!isJoinedRef.current) {
            socket.emit(SocketEvent.LISTENER_JOIN, {
              slack_id: user.slack_id,
              display_name: user.display_name,
              avatar_url: user.avatar_url,
            });
            isJoinedRef.current = true;
            joinedIdentityRef.current = getIdentityKey(user);
          }
        }, DEBOUNCE_MS);
      } else if (effectiveState === "buffering") {
        // Already joined but now buffering.
        // If nowPlaying is false the broadcast was explicitly stopped — use the
        // short debounce so the jamming list clears quickly.
        // If nowPlaying is true it's a normal song transition — use the long
        // safety-net timer so the list doesn't briefly hit 0 during auto-advance.
        const leaveDelay = nowPlaying ? BUFFERING_LEAVE_DEBOUNCE_MS : DEBOUNCE_MS;
        debounceTimerRef.current = setTimeout(() => {
          debounceTimerRef.current = null;
          if (isJoinedRef.current) {
            socket.emit(SocketEvent.LISTENER_LEAVE);
            isJoinedRef.current = false;
            joinedIdentityRef.current = null;
          }
        }, leaveDelay);
      }
      // "playing" + already joined → no action; pending timer already cleared above
    } else {
      // idle / paused / error
      if (isJoinedRef.current) {
        debounceTimerRef.current = setTimeout(() => {
          debounceTimerRef.current = null;
          if (isJoinedRef.current) {
            socket.emit(SocketEvent.LISTENER_LEAVE);
            isJoinedRef.current = false;
            joinedIdentityRef.current = null;
          }
        }, DEBOUNCE_MS);
      }
    }

    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
    };
  }, [effectiveState, user, isDemo, nowPlaying]);

  // Cleanup on unmount — send leave immediately
  useEffect(() => {
    return () => {
      if (isJoinedRef.current) {
        socket.emit(SocketEvent.LISTENER_LEAVE);
        isJoinedRef.current = false;
        joinedIdentityRef.current = null;
      }
    };
  }, []);

  // If user identity changes while actively joined, refresh listener payload
  // without reconnecting socket or toggling stream playback.
  useEffect(() => {
    if (isDemo || !user || !isJoinedRef.current) return;

    const nextKey = getIdentityKey(user);
    if (joinedIdentityRef.current === nextKey) return;

    socket.emit(SocketEvent.LISTENER_JOIN, {
      slack_id: user.slack_id,
      display_name: user.display_name,
      avatar_url: user.avatar_url,
    });
    joinedIdentityRef.current = nextKey;
  }, [user, isDemo]);
}
