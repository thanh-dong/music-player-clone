/**
 * Soak test: 30-50 VUs sustained for 30+ minutes.
 * Purpose: Detect memory leaks, WAL file growth, connection leaks, latency drift.
 *
 * Watch for:
 * - Bun process memory (RSS) growing steadily
 * - SQLite WAL file growing unbounded
 * - Socket.IO connection count not dropping after clients disconnect
 * - Response times increasing over time (latency drift)
 *
 * Run: k6 run --out web-dashboard scenarios/soak.js
 */
import http from "k6/http";
import { sleep, group } from "k6";
import { Trend, Counter } from "k6/metrics";
import { textSummary } from "https://jslib.k6.io/k6-summary/0.1.0/index.js";
import { htmlReport } from "https://raw.githubusercontent.com/benc-uk/k6-reporter/main/dist/bundle.js";
import { BASE_URL, internalHeaders, withSession, soakThresholds, pickYoutubeUrl } from "../helpers/config.js";
import { checkSuccess, checkHealth, checkAddSong, addSongResponseParams } from "../helpers/checks.js";

const sessions = JSON.parse(open("../test-sessions.json"));

const latencyOverTime = new Trend("soak_latency_over_time", true);
const soakErrors = new Counter("soak_errors");

export const options = {
  scenarios: {
    soak: {
      executor: "ramping-vus",
      startVUs: 0,
      stages: [
        { duration: "2m", target: 40 },     // Warm up
        { duration: "30m", target: 40 },     // Sustained load
        { duration: "2m", target: 0 },       // Cool down
      ],
    },
  },
  thresholds: {
    ...soakThresholds,
    soak_errors: ["count<50"],
  },
};

export default function () {
  const user = sessions[__VU % sessions.length];
  const headers = internalHeaders();

  // Health check every iteration to detect server degradation
  const healthRes = http.get(`${BASE_URL}/health`, {
    tags: { endpoint: "health" },
  });
  checkHealth(healthRes);

  // Standard page load flow
  group("soak_page_load", () => {
    const responses = http.batch([
      ["POST", `${BASE_URL}/internal/auth/me`,
        withSession(user.sessionId), { headers, tags: { endpoint: "auth_me" } }],
      ["POST", `${BASE_URL}/internal/playlist/today`,
        withSession(user.sessionId), { headers, tags: { endpoint: "playlist_today" } }],
      ["POST", `${BASE_URL}/internal/dashboard/stats`,
        withSession(user.sessionId), { headers, tags: { endpoint: "dashboard_stats" } }],
    ]);

    const names = ["auth/me", "playlist/today", "dashboard/stats"];
    responses.forEach((res, i) => {
      const passed = checkSuccess(res, names[i]);
      latencyOverTime.add(res.timings.duration);
      if (!passed) soakErrors.add(1);
    });
  });

  sleep(Math.random() * 3 + 2);

  // Vote (20% of iterations to keep write pressure steady)
  if (Math.random() < 0.20) {
    group("soak_vote", () => {
      const playlistRes = http.post(
        `${BASE_URL}/internal/playlist/today`,
        withSession(user.sessionId),
        { headers, tags: { endpoint: "playlist_today" } }
      );

      if (playlistRes.status === 200) {
        try {
          const songs = playlistRes.json().data || [];
          if (songs.length > 0) {
            const song = songs[Math.floor(Math.random() * songs.length)];
            const voteRes = http.post(
              `${BASE_URL}/internal/votes/toggle`,
              withSession(user.sessionId, { song_id: song.id }),
              { headers, tags: { endpoint: "vote_toggle" } }
            );
            checkSuccess(voteRes, "votes/toggle");
          }
        } catch {
          // continue
        }
      }
    });
  }

  // Add a song (5% of iterations to keep steady write pressure)
  if (Math.random() < 0.05) {
    group("soak_add_song", () => {
      const addRes = http.post(
        `${BASE_URL}/internal/songs/add`,
        withSession(user.sessionId, { youtube_url: pickYoutubeUrl(__VU, __ITER) }),
        { headers, tags: { endpoint: "songs_add" }, ...addSongResponseParams }
      );
      const passed = checkAddSong(addRes);
      if (!passed) soakErrors.add(1);
    });
  }

  // Browse other pages occasionally
  if (Math.random() < 0.15) {
    group("soak_leaderboard", () => {
      const res = http.post(
        `${BASE_URL}/internal/leaderboard/rankings`,
        withSession(user.sessionId, { period: "week" }),
        { headers, tags: { endpoint: "leaderboard_rankings" } }
      );
      checkSuccess(res, "leaderboard/rankings");
    });
  }

  if (Math.random() < 0.10) {
    group("soak_history", () => {
      const res = http.post(
        `${BASE_URL}/internal/history/dates`,
        withSession(user.sessionId),
        { headers, tags: { endpoint: "history_dates" } }
      );
      checkSuccess(res, "history/dates");
    });
  }

  sleep(Math.random() * 5 + 5);
}

export function handleSummary(data) {
  return {
    stdout: textSummary(data, { indent: " ", enableColors: true }),
    "reports/soak-summary.html": htmlReport(data),
    "reports/soak-summary.json": JSON.stringify(data, null, 2),
  };
}
