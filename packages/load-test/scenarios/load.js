/**
 * Load test: Simulates normal-to-peak traffic patterns.
 * browse (70%): page load batch, leaderboard, achievements, history
 * interact (30%): vote toggle, flag, skip check
 *
 * Run: k6 run --out web-dashboard scenarios/load.js
 * Dashboard: http://127.0.0.1:5665
 */
import http from "k6/http";
import { sleep, group } from "k6";
import { textSummary } from "https://jslib.k6.io/k6-summary/0.1.0/index.js";
import { htmlReport } from "https://raw.githubusercontent.com/benc-uk/k6-reporter/main/dist/bundle.js";
import { BASE_URL, internalHeaders, withSession, defaultThresholds, pickYoutubeUrl } from "../helpers/config.js";
import { checkSuccess, checkAddSong, addSongResponseParams } from "../helpers/checks.js";

const sessions = JSON.parse(open("../test-sessions.json"));

export const options = {
  scenarios: {
    browse: {
      executor: "ramping-vus",
      startVUs: 0,
      stages: [
        { duration: "1m", target: 35 },
        { duration: "5m", target: 70 },
        { duration: "2m", target: 100 },
        { duration: "1m", target: 0 },
      ],
      exec: "browseScenario",
    },
    interact: {
      executor: "ramping-vus",
      startVUs: 0,
      stages: [
        { duration: "1m", target: 10 },
        { duration: "5m", target: 20 },
        { duration: "2m", target: 30 },
        { duration: "1m", target: 0 },
      ],
      exec: "interactScenario",
    },
  },
  thresholds: {
    ...defaultThresholds,
    "http_req_duration{endpoint:playlist_today}": ["p(95)<300"],
    "http_req_duration{endpoint:dashboard_stats}": ["p(95)<300"],
    "http_req_duration{endpoint:vote_toggle}": ["p(95)<500"],
  },
};

export function browseScenario() {
  const user = sessions[__VU % sessions.length];
  const headers = internalHeaders();

  group("page_load", () => {
    const responses = http.batch([
      ["POST", `${BASE_URL}/internal/auth/me`,
        withSession(user.sessionId), { headers, tags: { endpoint: "auth_me" } }],
      ["POST", `${BASE_URL}/internal/playlist/today`,
        withSession(user.sessionId), { headers, tags: { endpoint: "playlist_today" } }],
      ["POST", `${BASE_URL}/internal/dashboard/stats`,
        withSession(user.sessionId), { headers, tags: { endpoint: "dashboard_stats" } }],
      ["POST", `${BASE_URL}/internal/playlist/now-playing`,
        withSession(user.sessionId), { headers, tags: { endpoint: "now_playing" } }],
    ]);

    const names = ["auth/me", "playlist/today", "dashboard/stats", "now-playing"];
    responses.forEach((res, i) => checkSuccess(res, names[i]));
  });

  sleep(Math.random() * 3 + 2);

  group("check_leaderboard", () => {
    const res = http.post(
      `${BASE_URL}/internal/leaderboard/rankings`,
      withSession(user.sessionId, { period: "week" }),
      { headers, tags: { endpoint: "leaderboard_rankings" } }
    );
    checkSuccess(res, "leaderboard/rankings");
  });

  sleep(Math.random() * 2 + 1);

  group("check_achievements", () => {
    const res = http.post(
      `${BASE_URL}/internal/achievements/user`,
      withSession(user.sessionId, { user_id: user.userId }),
      { headers, tags: { endpoint: "achievements_user" } }
    );
    checkSuccess(res, "achievements/user");
  });

  sleep(Math.random() * 2 + 1);

  group("check_history", () => {
    const res = http.post(
      `${BASE_URL}/internal/history/dates`,
      withSession(user.sessionId),
      { headers, tags: { endpoint: "history_dates" } }
    );
    checkSuccess(res, "history/dates");
  });

  sleep(Math.random() * 5 + 3);
}

export function interactScenario() {
  const user = sessions[__VU % sessions.length];
  const headers = internalHeaders();

  group("vote_on_song", () => {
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
        // Parse error, continue
      }
    }
  });

  sleep(Math.random() * 5 + 5);

  // Add a song (15% chance per cycle)
  if (Math.random() < 0.15) {
    group("add_song", () => {
      const addRes = http.post(
        `${BASE_URL}/internal/songs/add`,
        withSession(user.sessionId, { youtube_url: pickYoutubeUrl(__VU, __ITER) }),
        { headers, tags: { endpoint: "songs_add" }, ...addSongResponseParams }
      );
      checkAddSong(addRes);
    });

    sleep(Math.random() * 2 + 1);
  }

  // Flag a random song (10% chance per cycle)
  if (Math.random() < 0.10) {
    group("flag_song", () => {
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
              withSession(user.sessionId, { song_id: song.id, reason: "load-test" }),
              { headers, tags: { endpoint: "flag_song" } }
            );
            checkSuccess(flagRes, "songs/flag");
          }
        } catch {
          // continue
        }
      }
    });
  }

  sleep(Math.random() * 3 + 2);

  group("check_today_count", () => {
    const res = http.post(
      `${BASE_URL}/internal/songs/today-count`,
      withSession(user.sessionId, { user_id: user.userId }),
      { headers, tags: { endpoint: "songs_today_count" } }
    );
    checkSuccess(res, "songs/today-count");
  });

  sleep(Math.random() * 3 + 2);

  group("check_skip_status", () => {
    const res = http.post(
      `${BASE_URL}/internal/skips/status`,
      withSession(user.sessionId, { user_id: user.userId }),
      { headers, tags: { endpoint: "skips_status" } }
    );
    checkSuccess(res, "skips/status");
  });

  sleep(Math.random() * 10 + 5);
}

export function handleSummary(data) {
  return {
    stdout: textSummary(data, { indent: " ", enableColors: true }),
    "reports/load-summary.html": htmlReport(data),
    "reports/load-summary.json": JSON.stringify(data, null, 2),
  };
}
