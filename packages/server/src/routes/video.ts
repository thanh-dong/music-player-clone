import { Hono } from "hono";
import { cors } from "hono/cors";
import { WEB_APP_ORIGINS } from "../lib/config.js";
import { addVideoClient, removeVideoClient } from "../lib/video-clients.js";

const app = new Hono();

app.use("/*", cors({ origin: WEB_APP_ORIGINS, credentials: true }));

/**
 * GET /video/stream
 *
 * Returns a chunked binary stream of fMP4 video data.
 * The client connects here after receiving a `video:ready` Socket.IO event.
 * Late joiners receive the init segment + all buffered media segments on connect.
 * This keeps heavy binary traffic off the Socket.IO connection.
 */
app.get("/stream", (c) => {
  const clientId = c.req.query("clientId")?.slice(0, 120);
  let controller: ReadableStreamDefaultController<Uint8Array>;

  const stream = new ReadableStream<Uint8Array>({
    start(ctrl) {
      controller = ctrl;
      addVideoClient(ctrl, clientId);
    },
    cancel() {
      removeVideoClient(controller);
    },
  });

  return c.body(stream, {
    headers: {
      "Content-Type": "video/mp4",
      "Cache-Control": "no-cache, no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Accel-Buffering": "no",
    },
  });
});

export const videoRoutes = app;
