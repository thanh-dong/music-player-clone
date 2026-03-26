import type { ListenerInfo } from "@music-player/shared";
import { LISTENER_BROADCAST_DEBOUNCE_MS, SocketEvent } from "@music-player/shared";
import { io } from "./io.js";

/** Map of socket.id -> ListenerInfo for active listeners */
const listenersBySocket = new Map<string, ListenerInfo>();

/** Reverse index: slack_id -> Set of socket.ids (for dedup) */
const socketsBySlackId = new Map<string, Set<string>>();

let broadcastTimer: ReturnType<typeof setTimeout> | null = null;

/** Track previous listener signature to skip true no-op broadcasts */
let lastBroadcastSignature = "";

function buildListenersSignature(listeners: ListenerInfo[]): string {
  return listeners
    .map(
      (l) =>
        `${l.slack_id}|${l.display_name}|${l.avatar_url ?? ""}|${l.avatar_style ?? ""}|${l.avatar_seed ?? ""}`,
    )
    .sort()
    .join(";");
}

function scheduleBroadcast(): void {
  if (broadcastTimer) return;
  broadcastTimer = setTimeout(() => {
    broadcastTimer = null;
    broadcastListeners();
  }, LISTENER_BROADCAST_DEBOUNCE_MS);
}

function broadcastListeners(): void {
  const unique = getUniqueListeners();
  const signature = buildListenersSignature(unique);

  // Skip broadcast only when payload is truly unchanged.
  if (signature === lastBroadcastSignature) return;
  lastBroadcastSignature = signature;

  // Only send to production sockets, skip demo room
  io.except("demo").emit(SocketEvent.LISTENERS_UPDATED, unique);
}

/** Returns deduplicated listener list (one entry per slack_id). */
export function getUniqueListeners(): ListenerInfo[] {
  const seen = new Map<string, ListenerInfo>();
  for (const info of listenersBySocket.values()) {
    if (!seen.has(info.slack_id)) {
      seen.set(info.slack_id, info);
    }
  }
  return Array.from(seen.values());
}

export function addListener(socketId: string, info: ListenerInfo): void {
  listenersBySocket.set(socketId, info);

  let sockets = socketsBySlackId.get(info.slack_id);
  if (!sockets) {
    sockets = new Set();
    socketsBySlackId.set(info.slack_id, sockets);
  }
  sockets.add(socketId);

  scheduleBroadcast();
}

export function removeListener(socketId: string): void {
  const info = listenersBySocket.get(socketId);
  if (!info) return;

  listenersBySocket.delete(socketId);

  const sockets = socketsBySlackId.get(info.slack_id);
  if (sockets) {
    sockets.delete(socketId);
    if (sockets.size === 0) {
      socketsBySlackId.delete(info.slack_id);
    }
  }

  scheduleBroadcast();
}

/** Remove all sockets for a given socket.id (called on disconnect). */
export function removeListenerBySocketId(socketId: string): void {
  removeListener(socketId);
}

/**
 * Update display name and avatar preference for all active listener sockets of a user.
 * Returns true when at least one active listener entry was updated.
 */
export function updateListenerIdentity(
  slackId: string,
  displayName: string,
  avatarStyle: string | null,
  avatarSeed: string | null = null,
): boolean {
  const sockets = socketsBySlackId.get(slackId);
  if (!sockets || sockets.size === 0) return false;

  let updated = false;
  for (const socketId of sockets) {
    const current = listenersBySocket.get(socketId);
    if (!current) continue;
    const changed =
      current.display_name !== displayName ||
      current.avatar_style !== avatarStyle ||
      current.avatar_seed !== avatarSeed;
    if (!changed) continue;
    listenersBySocket.set(socketId, {
      ...current,
      display_name: displayName,
      avatar_style: avatarStyle,
      avatar_seed: avatarSeed,
    });
    updated = true;
  }

  if (updated) scheduleBroadcast();
  return updated;
}
