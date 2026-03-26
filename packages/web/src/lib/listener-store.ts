import type { ListenerInfo } from "@music-player/shared";
import { SocketEvent } from "@music-player/shared";
import { socket } from "./socket.js";

/** Module-level store so we never miss broadcasts from the server. */
let latestListeners: ListenerInfo[] = [];
const subscribers = new Set<() => void>();

socket.on(SocketEvent.LISTENERS_UPDATED, (list: ListenerInfo[]) => {
  latestListeners = list;
  for (const cb of subscribers) cb();
});

// Server sends the list on connect, but this module may load after that.
// Request once if we missed it. No need to re-request on reconnect —
// the server auto-sends on every new connection.
if (socket.connected) {
  // biome-ignore lint/suspicious/noExplicitAny: client→server event not in typed listen map
  (socket as any).emit(SocketEvent.LISTENER_REQUEST);
}

export function getListeners(): ListenerInfo[] {
  return latestListeners;
}

export function subscribeListeners(cb: () => void): () => void {
  subscribers.add(cb);
  return () => {
    subscribers.delete(cb);
  };
}
