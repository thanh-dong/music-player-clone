import { Hono } from "hono";
import { INTERNAL_API_SECRET } from "../../lib/config.js";
import type { AdminEnv } from "../../lib/middleware.js";
import { adminMiddleware, authMiddleware } from "../../lib/middleware.js";
import { demoRoutes } from "../demo.js";
import { adminBinariesRoutes } from "./admin-binaries.js";
import { adminBlacklistRoutes } from "./admin-blacklist.js";
import { adminCookiesRoutes } from "./admin-cookies.js";
import { adminFeatureFlagsRoutes } from "./admin-feature-flags.js";
import { adminFlaggedRoutes } from "./admin-flagged.js";
import { adminKaraokeRoutes } from "./admin-karaoke.js";
import { adminPlaylistRoutes } from "./admin-playlist.js";
import { adminScheduleRoutes } from "./admin-schedule.js";
import { adminUsersRoutes } from "./admin-users.js";
import { adminVoiceBotRoutes } from "./admin-voice-bot.js";
import { authRoutes } from "./auth.js";
import { featureRequestsRoutes } from "./feature-requests.js";
import { gamificationRoutes } from "./gamification.js";
import { playlistRoutes } from "./playlist.js";
import { profileRoutes } from "./profile.js";
import { reactionsRoutes } from "./reactions.js";
import { songsRoutes } from "./songs.js";
import { userPlaylistsRoutes } from "./user-playlists.js";
import { votesRoutes } from "./votes.js";

const app = new Hono<AdminEnv>();

// ── Secret middleware ────────────────────────────────────────────────
app.use("*", async (c, next) => {
  if (c.req.header("x-internal-secret") !== INTERNAL_API_SECRET) {
    return c.json({ success: false, error: "Forbidden" }, 403);
  }
  await next();
});

// ── Route mounts ─────────────────────────────────────────────────────
app.route("/demo", demoRoutes);
app.route("/auth", authRoutes);

// Admin routes (auth + admin middleware applied to all /admin/* paths)
app.use("/admin/*", authMiddleware, adminMiddleware);
app.route("/admin", adminUsersRoutes);
app.route("/admin/blacklist", adminBlacklistRoutes);
app.route("/admin/flagged", adminFlaggedRoutes);
app.route("/admin", adminPlaylistRoutes);
app.route("/admin/binaries", adminBinariesRoutes);
app.route("/admin/cookies", adminCookiesRoutes);
app.route("/admin/voice-bot", adminVoiceBotRoutes);
app.route("/admin", adminScheduleRoutes);
app.route("/admin", adminKaraokeRoutes);
app.route("/admin/feature-flags", adminFeatureFlagsRoutes);

app.route("/songs", songsRoutes);
app.route("/votes", votesRoutes);
app.route("/reactions", reactionsRoutes);
app.route("/feature-requests", featureRequestsRoutes);
app.route("/playlist", playlistRoutes);
app.route("/user-playlists", userPlaylistsRoutes);
app.route("/profile", profileRoutes);

// Gamification spans multiple prefixes (/skips, /dashboard, /achievements, /leaderboard, /history)
app.route("/", gamificationRoutes);

export { app as internalRoutes };
