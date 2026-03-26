import type { ListenerInfo, SocketEventMap } from "@music-player/shared";
import { SocketEvent } from "@music-player/shared";
import { Server } from "socket.io";
import { WEB_APP_ORIGINS } from "./config.js";
import { prodDb } from "./db.js";
import { isKaraokeModeActive } from "./karaoke-state.js";
import { parseSessionIdFromCookieHeader, resolveListenerIdentity } from "./listener-identity.js";
import { addListener, getUniqueListeners, removeListenerBySocketId } from "./listener-tracking.js";
import { getCurrentStreamInfo } from "./stream-session.js";
import { getVideoReadyPayload } from "./video-streaming.js";

type ClientToServerEvents = {
  [SocketEvent.LISTENER_JOIN]: (info: unknown) => void;
  [SocketEvent.LISTENER_LEAVE]: () => void;
  [SocketEvent.LISTENER_REQUEST]: () => void;
};

function getAuthenticatedSocketUser(cookieHeader: string | undefined): ListenerInfo | null {
  const sessionId = parseSessionIdFromCookieHeader(cookieHeader);
  if (!sessionId) return null;

  const now = new Date().toISOString();
  const row = prodDb
    .prepare(
      `SELECT u.slack_id, COALESCE(u.alias_name, u.display_name) AS display_name, u.avatar_url, u.avatar_style, u.avatar_seed
       FROM sessions s
       JOIN users u ON u.slack_id = s.user_id
       WHERE s.id = ?1 AND s.expires_at > ?2`,
    )
    .get(sessionId, now) as {
    slack_id: string;
    display_name: string;
    avatar_url: string | null;
    avatar_style: string | null;
    avatar_seed: string | null;
  } | null;

  if (!row) return null;

  return {
    slack_id: row.slack_id,
    display_name: row.display_name,
    avatar_url: row.avatar_url,
    avatar_style: row.avatar_style,
    avatar_seed: row.avatar_seed,
  };
}

export const io = new Server<ClientToServerEvents, SocketEventMap>({
  cors: { origin: WEB_APP_ORIGINS, credentials: true },
});

io.on("connection", (socket) => {
  const isDemo = socket.handshake.query.demo === "true";
  if (isDemo) {
    void socket.join("demo");
  }

  // Send current stream info so the client knows to open the HTTP audio stream
  const info = getCurrentStreamInfo();
  if (info) {
    socket.emit(SocketEvent.AUDIO_READY, info);
  }

  // Sync karaoke state so late-joining clients know karaoke is active
  if (isKaraokeModeActive()) {
    socket.emit(SocketEvent.KARAOKE_ENABLED);
    const videoReady = getVideoReadyPayload();
    if (videoReady) {
      socket.emit(SocketEvent.VIDEO_READY, videoReady);
    }
  }

  // Listener tracking (production only)
  if (!isDemo) {
    // Send current list on connect (client may also request via LISTENER_REQUEST)
    socket.emit(SocketEvent.LISTENERS_UPDATED, getUniqueListeners());

    socket.on(SocketEvent.LISTENER_JOIN, (listenerInfo: unknown) => {
      const authenticatedUser = getAuthenticatedSocketUser(socket.handshake.headers.cookie);
      const resolved = resolveListenerIdentity(listenerInfo, authenticatedUser);
      if (!resolved) return;
      addListener(socket.id, resolved);
    });

    socket.on(SocketEvent.LISTENER_LEAVE, () => {
      removeListenerBySocketId(socket.id);
    });

    socket.on(SocketEvent.LISTENER_REQUEST, () => {
      socket.emit(SocketEvent.LISTENERS_UPDATED, getUniqueListeners());
    });
  }

  socket.on("disconnect", () => {
    removeListenerBySocketId(socket.id);
  });
});
