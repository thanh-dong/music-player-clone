/**
 * Spike test: Sudden traffic surge simulation.
 * Pattern: 10 VU baseline -> 300 spike -> 10 recovery -> 400 spike -> cooldown
 * Tests: connection handling, session query throughput, recovery behavior
 *
 * Run: k6 run --out web-dashboard scenarios/spike.js
 */
import http from "k6/http";
import { sleep, group } from "k6";
import { Counter, Trend } from "k6/metrics";
import { textSummary } from "https://jslib.k6.io/k6-summary/0.1.0/index.js";
import { htmlReport } from "https://raw.githubusercontent.com/benc-uk/k6-reporter/main/dist/bundle.js";
import { BASE_URL, internalHeaders, withSession, stressThresholds, pickYoutubeUrl } from "../helpers/config.js";
import { checkSuccess, checkAddSong, addSongResponseParams } from "../helpers/checks.js";

const sessions = JSON.parse(open("../test-sessions.json"));

const spikeErrors = new Counter("spike_errors");
const recoveryLatency = new Trend("recovery_latency", true);

export const options = {
  scenarios: {
    spike: {
      executor: "ramping-vus",
      startVUs: 0,
      stages: [
        { duration: "30s", target: 10 },
        { duration: "1m", target: 10 },
        { duration: "10s", target: 300 },
        { duration: "2m", target: 300 },
        { duration: "10s", target: 10 },
        { duration: "1m", target: 10 },
        { duration: "10s", target: 400 },
        { duration: "2m", target: 400 },
        { duration: "30s", target: 0 },
      ],
    },
  },
  thresholds: {
    ...stressThresholds,
    spike_errors: ["count<50"],
  },
};

export default function () {
  const user = sessions[__VU % sessions.length];
  const headers = internalHeaders();

  // Page load burst (most critical during spikes -- all users hit these on login)
  group("spike_page_load", () => {
    const responses = http.batch([
      ["POST", `${BASE_URL}/internal/auth/me`,
        withSession(user.sessionId),
        { headers, tags: { endpoint: "auth_me" } }],
      ["POST", `${BASE_URL}/internal/playlist/today`,
        withSession(user.sessionId),
        { headers, tags: { endpoint: "playlist_today" } }],
      ["POST", `${BASE_URL}/internal/dashboard/stats`,
        withSession(user.sessionId),
        { headers, tags: { endpoint: "dashboard_stats" } }],
      ["POST", `${BASE_URL}/internal/playlist/now-playing`,
        withSession(user.sessionId),
        { headers, tags: { endpoint: "now_playing" } }],
    ]);

    const names = ["auth/me", "playlist/today", "dashboard/stats", "now-playing"];
    responses.forEach((res, i) => {
      const passed = checkSuccess(res, names[i]);
      if (!passed) spikeErrors.add(1);
      recoveryLatency.add(res.timings.duration);
    });
  });

  sleep(Math.random() * 2 + 1);

  // 10% of users add a song during the spike
  if (Math.random() < 0.1) {
    group("spike_add_song", () => {
      const addRes = http.post(
        `${BASE_URL}/internal/songs/add`,
        withSession(user.sessionId, { youtube_url: pickYoutubeUrl(__VU, __ITER) }),
        { headers, tags: { endpoint: "songs_add" }, ...addSongResponseParams }
      );
      const passed = checkAddSong(addRes);
      if (!passed) spikeErrors.add(1);
    });
  }

  // 30% of users also vote during the spike
  if (Math.random() < 0.3) {
    group("spike_vote", () => {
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

  sleep(Math.random() * 2 + 0.5);
}

export function handleSummary(data) {
  return {
    stdout: textSummary(data, { indent: " ", enableColors: true }),
    "reports/spike-summary.html": htmlReport(data),
    "reports/spike-summary.json": JSON.stringify(data, null, 2),
  };
}
