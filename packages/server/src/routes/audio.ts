import { Hono } from "hono";
import { cors } from "hono/cors";
import { addAudioClient, removeAudioClient } from "../lib/audio-clients.js";
import { WEB_APP_ORIGINS } from "../lib/config.js";
import { getCurrentStreamInfo } from "../lib/stream-session.js";

const app = new Hono();

app.use("/*", cors({ origin: WEB_APP_ORIGINS, credentials: true }));

/**
 * GET /audio/stream
 *
 * Returns a chunked binary stream of Ogg Opus audio data.
 * The client connects here after receiving an `audio:ready` Socket.IO event.
 * This keeps heavy binary traffic off the Socket.IO connection.
 */
app.get("/stream", (c) => {
  const streamId = c.req.query("streamId")?.slice(0, 120);
  const clientId = c.req.query("clientId")?.slice(0, 120);
  const streamInfo = getCurrentStreamInfo();

  if (!streamId || !streamInfo || streamInfo.streamId !== streamId) {
    return c.json({ success: false, error: "Audio stream is no longer active" }, 404);
  }

  let controller: ReadableStreamDefaultController<Uint8Array>;

  const stream = new ReadableStream<Uint8Array>({
    start(ctrl) {
      controller = ctrl;
      addAudioClient(ctrl, clientId);
    },
    cancel() {
      removeAudioClient(controller);
    },
  });

  return c.body(stream, {
    headers: {
      "Content-Type": streamInfo.mimeType,
      "Cache-Control": "no-cache, no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Accel-Buffering": "no",
    },
  });
});

export const audioRoutes = app;
