import { Server as Engine } from "@socket.io/bun-engine";
import { Hono } from "hono";
import { PORT, SERVER_IDLE_TIMEOUT_SECONDS } from "./lib/config.js";
import { audioRoutes } from "./routes/audio.js";
import { internalRoutes } from "./routes/internal/index.js";
import { slackRoutes } from "./routes/slack.js";
import { videoRoutes } from "./routes/video.js";
import "./lib/db.js";
import { handleAudioFinished } from "./lib/audio-advance.js";
import { scheduleBinaryAutoUpdate } from "./lib/binary-update-scheduler.js";
import { io } from "./lib/io.js";
import { setKaraokeMode } from "./lib/karaoke-state.js";
import { schedulePlaybackWindows } from "./lib/playback-schedule.js";
import { scheduleDailyReset } from "./lib/reset-scheduler.js";
import { getAppState } from "./lib/slack-notify.js";
import { stopAudio } from "./lib/stream-session.js";
import { disableKaraoke, registerVideoFinishedCallback } from "./lib/video-streaming.js";

const app = new Hono();

app.route("/internal", internalRoutes);
app.route("/slack", slackRoutes);
app.route("/audio", audioRoutes);
app.route("/video", videoRoutes);

app.get("/health", (c) => c.json({ status: "ok" }));

scheduleDailyReset();
schedulePlaybackWindows();
scheduleBinaryAutoUpdate();
// Wire video end → auto-advance (same path as audio finishing naturally)
registerVideoFinishedCallback(handleAudioFinished);
// Restore playback mode flag from DB — sets the in-memory flag only, no pipeline started.
// Actual playback starts via manual trigger or schedule window open.
if (getAppState("playback_mode") === "karaoke") {
  setKaraokeMode(true);
  console.log("[server] Restored karaoke mode from app_state (idle)");
}

console.log(`@music-player/server listening on port ${PORT}`);

const engine = new Engine();
io.bind(engine);

const { websocket } = engine.handler();

export { app as honoApp };

// Graceful shutdown: kill FFmpeg process on server exit
function handleShutdown(): void {
  console.log("[server] Shutting down, stopping audio stream...");
  stopAudio();
  disableKaraoke();
  process.exit(0);
}

process.on("SIGINT", handleShutdown);
process.on("SIGTERM", handleShutdown);

export default {
  port: PORT,
  idleTimeout: SERVER_IDLE_TIMEOUT_SECONDS,
  fetch(
    req: Request,
    server?: Parameters<typeof engine.handleRequest>[1],
  ): Response | Promise<Response> {
    const url = new URL(req.url);
    if (server && url.pathname.startsWith("/socket.io/")) {
      return engine.handleRequest(req, server);
    }
    return app.fetch(req);
  },
  websocket,
};
