/**
 * Smoke test: 2 VUs, 30s. Verifies all critical endpoints respond correctly.
 * Run: k6 run --out web-dashboard scenarios/smoke.js
 */
import http from "k6/http";
import { sleep } from "k6";
import { textSummary } from "https://jslib.k6.io/k6-summary/0.1.0/index.js";
import { htmlReport } from "https://raw.githubusercontent.com/benc-uk/k6-reporter/main/dist/bundle.js";
import { BASE_URL, internalHeaders, withSession, smokeThresholds, pickYoutubeUrl } from "../helpers/config.js";
import { checkSuccess, checkHealth, checkAddSong, addSongResponseParams } from "../helpers/checks.js";

const sessions = JSON.parse(open("../test-sessions.json"));

export const options = {
  vus: 2,
  duration: "30s",
  thresholds: smokeThresholds,
};

export default function () {
  const user = sessions[__VU % sessions.length];
  const headers = internalHeaders();

  // 1. Health check (non-authenticated)
  const healthRes = http.get(`${BASE_URL}/health`, {
    tags: { endpoint: "health" },
  });
  checkHealth(healthRes);
  sleep(0.5);

  // 2. Auth check
  const authRes = http.post(
    `${BASE_URL}/internal/auth/me`,
    withSession(user.sessionId),
    { headers, tags: { endpoint: "auth_me" } }
  );
  checkSuccess(authRes, "auth/me");
  sleep(0.5);

  // 3. Today's playlist (heaviest read -- getRankedSongs query)
  const playlistRes = http.post(
    `${BASE_URL}/internal/playlist/today`,
    withSession(user.sessionId),
    { headers, tags: { endpoint: "playlist_today" } }
  );
  checkSuccess(playlistRes, "playlist/today");
  sleep(0.5);

  // 4. Dashboard stats
  const statsRes = http.post(
    `${BASE_URL}/internal/dashboard/stats`,
    withSession(user.sessionId),
    { headers, tags: { endpoint: "dashboard_stats" } }
  );
  checkSuccess(statsRes, "dashboard/stats");
  sleep(0.5);

  // 5. Leaderboard
  const leaderboardRes = http.post(
    `${BASE_URL}/internal/leaderboard/rankings`,
    withSession(user.sessionId, { period: "week" }),
    { headers, tags: { endpoint: "leaderboard_rankings" } }
  );
  checkSuccess(leaderboardRes, "leaderboard/rankings");
  sleep(0.5);

  // 6. Now playing
  const nowPlayingRes = http.post(
    `${BASE_URL}/internal/playlist/now-playing`,
    withSession(user.sessionId),
    { headers, tags: { endpoint: "now_playing" } }
  );
  checkSuccess(nowPlayingRes, "playlist/now-playing");
  sleep(0.5);

  // 7. Achievements
  const achievementsRes = http.post(
    `${BASE_URL}/internal/achievements/user`,
    withSession(user.sessionId, { user_id: user.userId }),
    { headers, tags: { endpoint: "achievements_user" } }
  );
  checkSuccess(achievementsRes, "achievements/user");
  sleep(0.5);

  // 8. Skip status
  const skipRes = http.post(
    `${BASE_URL}/internal/skips/status`,
    withSession(user.sessionId, { user_id: user.userId }),
    { headers, tags: { endpoint: "skips_status" } }
  );
  checkSuccess(skipRes, "skips/status");
  sleep(0.5);

  // 9. History dates
  const historyRes = http.post(
    `${BASE_URL}/internal/history/dates`,
    withSession(user.sessionId),
    { headers, tags: { endpoint: "history_dates" } }
  );
  checkSuccess(historyRes, "history/dates");
  sleep(0.5);

  // 10. Songs today count
  const todayCountRes = http.post(
    `${BASE_URL}/internal/songs/today-count`,
    withSession(user.sessionId, { user_id: user.userId }),
    { headers, tags: { endpoint: "songs_today_count" } }
  );
  checkSuccess(todayCountRes, "songs/today-count");
  sleep(0.5);

  // 11. Add a song (expects 200, 400, or 409 -- all valid)
  const addSongRes = http.post(
    `${BASE_URL}/internal/songs/add`,
    withSession(user.sessionId, { youtube_url: pickYoutubeUrl(__VU, __ITER) }),
    { headers, tags: { endpoint: "songs_add" }, ...addSongResponseParams }
  );
  checkAddSong(addSongRes);

  sleep(1);
}

export function handleSummary(data) {
  return {
    stdout: textSummary(data, { indent: " ", enableColors: true }),
    "reports/smoke-summary.html": htmlReport(data),
    "reports/smoke-summary.json": JSON.stringify(data, null, 2),
  };
}
