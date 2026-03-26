import type { SocketEventMap } from "@music-player/shared";
import { io, type Socket } from "socket.io-client";

// Connect to same origin — the dev server proxies /socket.io to the API server.
// In production, configure a reverse proxy for /socket.io instead.
// Force WebSocket transport to avoid HTTP long-polling overhead (each poll
// is an extra HTTP request through nginx → Node).
export const socket: Socket<SocketEventMap> = io({
  autoConnect: true,
  transports: ["websocket"],
  reconnectionDelay: 1000,
  reconnectionDelayMax: 30000,
  reconnectionAttempts: 10,
  randomizationFactor: 0.5,
});

socket.on("connect_error", (err) => {
  console.error("[socket] connect_error:", err.message);
});

socket.on("disconnect", (reason) => {
  console.warn("[socket] disconnected:", reason);
});

socket.io.on("reconnect_failed", () => {
  console.error("[socket] reconnect failed after all attempts");
});

// Re-establish connection when the tab returns from background/sleep.
// Mobile browsers and laptops closing lids silently kill WebSocket connections.
if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    if (socket.disconnected) {
      console.log("[socket] tab visible + disconnected — reconnecting");
      socket.connect();
    }
  });
}

/** Reconnect with demo query parameter for room assignment. */
export function reconnectSocket(isDemo: boolean): void {
  socket.disconnect();
  if (isDemo) {
    socket.io.opts.query = { demo: "true" };
  } else {
    socket.io.opts.query = {};
  }
  socket.connect();
}
