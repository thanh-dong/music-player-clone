/**
 * Stress test: Finds the breaking point by ramping to extreme VU counts.
 * Ramps: 0 -> 100 -> 200 -> 300 -> 400 -> 0 over 20 minutes.
 *
 * Key bottlenecks targeted:
 * - getRankedSongs() GROUP BY query under concurrent votes (O(N log N) per call)
 * - Session validation JOIN on every request
 * - Queue broadcast storm (no debounce on votes)
 *
 * Run: k6 run --out web-dashboard scenarios/stress.js
 */
import http from "k6/http";
import { sleep, group } from "k6";
import { Counter, Rate } from "k6/metrics";
import { textSummary } from "https://jslib.k6.io/k6-summary/0.1.0/index.js";
import { htmlReport } from "https://raw.githubusercontent.com/benc-uk/k6-reporter/main/dist/bundle.js";
import { BASE_URL, internalHeaders, withSession, stressThresholds, pickYoutubeUrl } from "../helpers/config.js";
import { checkSuccess, checkAddSong, addSongResponseParams } from "../helpers/checks.js";

const sessions = JSON.parse(open("../test-sessions.json"));

const failedChecks = new Rate("failed_checks");

export const options = {
  scenarios: {
    stress_ramp: {
      executor: "ramping-vus",
      startVUs: 0,
      stages: [
        { duration: "2m", target: 100 },
        { duration: "3m", target: 100 },
        { duration: "2m", target: 200 },
        { duration: "3m", target: 200 },
        { duration: "2m", target: 300 },
        { duration: "3m", target: 300 },
        { duration: "2m", target: 400 },
        { duration: "1m", target: 400 },
        { duration: "2m", target: 0 },
      ],
    },
  },
  thresholds: {
    ...stressThresholds,
    degraded_responses: ["count<200"],
    "http_req_duration{endpoint:vote_toggle}": ["p(95)<2000"],
    "http_req_duration{endpoint:playlist_today}": ["p(95)<1500"],
  },
};

export default function () {
  const user = sessions[__VU % sessions.length];
  const headers = internalHeaders();

  // Mixed workload: 50% reads, 25% votes, 10% add song, 10% flags, 5% other
  const action = Math.random();

  if (action < 0.50) {
    group("read_queue_and_stats", () => {
      const responses = http.batch([
        ["POST", `${BASE_URL}/internal/playlist/today`,
          withSession(user.sessionId), { headers, tags: { endpoint: "playlist_today" } }],
        ["POST", `${BASE_URL}/internal/dashboard/stats`,
          withSession(user.sessionId), { headers, tags: { endpoint: "dashboard_stats" } }],
      ]);
      responses.forEach((res, i) => {
        const names = ["playlist/today", "dashboard/stats"];
        const passed = checkSuccess(res, names[i]);
        failedChecks.add(!passed);
      });
    });

  } else if (action < 0.75) {
    // Vote path -- this is the heaviest write: triggers getRankedSongs() + broadcast
    group("vote_cycle", () => {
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
            const passed = checkSuccess(voteRes, "votes/toggle");
            failedChecks.add(!passed);
          }
        } catch {
          // continue
        }
      }
    });

  } else if (action < 0.85) {
    // Add song path -- exercises YouTube metadata fetch + DB insert + broadcasts
    group("add_song", () => {
      const addRes = http.post(
        `${BASE_URL}/internal/songs/add`,
        withSession(user.sessionId, { youtube_url: pickYoutubeUrl(__VU, __ITER) }),
        { headers, tags: { endpoint: "songs_add" }, ...addSongResponseParams }
      );
      const passed = checkAddSong(addRes);
      failedChecks.add(!passed);
    });

  } else if (action < 0.95) {
    // Flag path
    group("flag_cycle", () => {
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
            const flagRes = http.post(
              `${BASE_URL}/internal/songs/flag`,
              withSession(user.sessionId, { song_id: song.id, reason: "stress-test" }),
              { headers, tags: { endpoint: "flag_song" } }
            );
            checkSuccess(flagRes, "songs/flag");
          }
        } catch {
          // continue
        }
      }
    });

  } else {
    group("other_reads", () => {
      const endpoints = [
        { path: "/internal/leaderboard/rankings", extra: { period: "week" }, tag: "leaderboard" },
        { path: "/internal/achievements/user", extra: { user_id: user.userId }, tag: "achievements" },
        { path: "/internal/skips/status", extra: { user_id: user.userId }, tag: "skips" },
        { path: "/internal/history/dates", extra: {}, tag: "history" },
      ];
      const ep = endpoints[Math.floor(Math.random() * endpoints.length)];

      const res = http.post(
        `${BASE_URL}${ep.path}`,
        withSession(user.sessionId, ep.extra),
        { headers, tags: { endpoint: ep.tag } }
      );
      const passed = checkSuccess(res, ep.tag);
      failedChecks.add(!passed);
    });
  }

  sleep(Math.random() * 1 + 0.5);
}

export function handleSummary(data) {
  return {
    stdout: textSummary(data, { indent: " ", enableColors: true }),
    "reports/stress-summary.html": htmlReport(data),
    "reports/stress-summary.json": JSON.stringify(data, null, 2),
  };
}
