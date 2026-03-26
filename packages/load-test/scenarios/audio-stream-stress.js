/**
 * Audio stream stress test: Tests GET /audio/stream with many concurrent clients.
 *
 * The server broadcasts ~4KB Ogg Opus chunks every 200ms to ALL connected clients.
 * No client limit is enforced. At 1000 clients, that's ~20MB/s total network I/O.
 *
 * Prerequisites: test-sessions.json must exist (run seed-test-data.ts first).
 * The setup() function automatically starts playback of the first seeded song.
 *
 * Run: k6 run --out web-dashboard scenarios/audio-stream-stress.js
 */
import http from "k6/http";
import { check, sleep } from "k6";
import { Counter, Trend, Rate, Gauge } from "k6/metrics";
import { textSummary } from "https://jslib.k6.io/k6-summary/0.1.0/index.js";
import { htmlReport } from "https://raw.githubusercontent.com/benc-uk/k6-reporter/main/dist/bundle.js";
import { BASE_URL, internalHeaders, withSession } from "../helpers/config.js";

const sessions = JSON.parse(open("../test-sessions.json"));

// Absolute path to a test audio fixture. Bypasses yt-dlp so load tests work
// without YouTube access. Generate before running (or use docker-run.sh which
// generates it during build):
//   ffmpeg -f lavfi -i "sine=frequency=440:duration=600" -c:a pcm_s16le -ar 48000 -ac 2 /tmp/k6-test-audio.wav -y
const TEST_AUDIO_PATH = __ENV.TEST_AUDIO_PATH || "/tmp/k6-test-audio.wav";

// Custom metrics for audio stream analysis
const streamConnections = new Counter("stream_connections");
const streamErrors = new Counter("stream_errors");
const streamConnectSuccess = new Rate("stream_connect_success");
const streamFirstByte = new Trend("stream_first_byte_ms", true);
const streamBytesReceived = new Trend("stream_bytes_received", true);
const activeStreams = new Gauge("active_streams");

// k6 HTTP always waits for the response to complete. For an infinite audio
// stream this means every request will hit the timeout. Use a short timeout
// (10s) to collect enough data to validate the stream works, then move on.
const STREAM_TIMEOUT = "10s";

export const options = {
  scenarios: {
    audio_ramp: {
      executor: "ramping-vus",
      startVUs: 0,
      stages: [
        { duration: "30s", target: 50 },     // Start modest
        { duration: "2m", target: 200 },      // Normal team size
        { duration: "2m", target: 500 },      // Push limits
        { duration: "2m", target: 1000 },     // Target: find ceiling
        { duration: "1m", target: 1000 },     // Hold at max
        { duration: "1m", target: 0 },        // Ramp down
      ],
    },
  },
  thresholds: {
    // Stream is infinite so k6 always "times out" — don't use http_req_failed
    stream_connect_success: ["rate>0.90"],
    stream_first_byte_ms: ["p(95)<2000"],
    stream_errors: ["count<100"],
  },
};

/**
 * Setup: Start playback of a seeded song so the audio stream has data.
 * Returns the admin session for teardown.
 */
export function setup() {
  const headers = internalHeaders();

  // Verify server is running
  const healthRes = http.get(`${BASE_URL}/health`);
  const healthy = check(healthRes, {
    "setup - server healthy": (r) => r.status === 200,
  });
  if (!healthy) {
    console.error("Server not running at " + BASE_URL);
    return { adminSession: null, songId: null };
  }

  // Find admin session (first user is admin per seed script)
  const admin = sessions.find((s) => s.isAdmin);
  if (!admin) {
    console.error("No admin session found in test-sessions.json");
    return { adminSession: null, songId: null };
  }

  // Get today's playlist to find a song to play
  const playlistRes = http.post(
    `${BASE_URL}/internal/playlist/today`,
    withSession(admin.sessionId),
    { headers }
  );

  let songId = null;
  try {
    const body = playlistRes.json();
    if (body.success && body.data && body.data.songs && body.data.songs.length > 0) {
      songId = body.data.songs[0].id;
    }
  } catch (e) {
    console.error("Failed to parse playlist response");
  }

  if (!songId) {
    console.error("No songs found in today's playlist. Did you run seed-test-data.ts?");
    return { adminSession: admin.sessionId, songId: null };
  }

  // Start playback using a local test audio file to bypass yt-dlp.
  // The source_url override tells the server to stream from this file directly.
  const playBody = {
    session_id: admin.sessionId,
    song_id: songId,
    force_replay: true,
    source_url: TEST_AUDIO_PATH,
  };
  const playRes = http.post(
    `${BASE_URL}/internal/admin/playlist/play-song`,
    JSON.stringify(playBody),
    { headers }
  );

  check(playRes, {
    "setup - playback started": (r) => r.status === 200,
  });

  // Wait for FFmpeg to start + prebuffer to complete (~3-5s)
  console.log(`Started playback for song ${songId}, waiting for prebuffer...`);
  sleep(6);

  // Verify stream is actually producing data with a quick probe
  const probeRes = http.get(
    `${BASE_URL}/audio/stream?clientId=k6-setup-probe`,
    { timeout: "5s", responseType: "binary" }
  );
  const probeBytes = probeRes.body ? probeRes.body.byteLength || 0 : 0;
  console.log(`Stream probe received ${probeBytes} bytes`);

  return { adminSession: admin.sessionId, songId };
}

export default function (data) {
  if (!data.songId) {
    console.error("Skipping: no song playing (setup failed)");
    sleep(5);
    return;
  }

  const clientId = `k6-audio-${__VU}-${__ITER}`;

  activeStreams.add(1);
  streamConnections.add(1);

  // Connect to the audio stream endpoint.
  // k6's http.get() blocks until body completes or timeout. Since the audio
  // stream is infinite, it will always hit the timeout. This is expected —
  // we validate by checking bytes received and TTFB, not HTTP status.
  const res = http.get(
    `${BASE_URL}/audio/stream?clientId=${clientId}`,
    {
      timeout: STREAM_TIMEOUT,
      tags: { endpoint: "audio_stream" },
      responseType: "binary",
      // Don't count timeouts as http_req_failed — streaming always times out
      responseCallback: http.expectedStatuses({ min: 0, max: 599 }),
    }
  );

  activeStreams.add(-1);

  const bytesReceived = res.body ? (res.body.byteLength || 0) : 0;
  const ttfb = res.timings.waiting || 0;

  // For streaming endpoints, success = received audio data.
  // Status may be 0 (timeout) or 200, both are acceptable if data was received.
  const connected = check(res, {
    "audio_stream - received data": () => bytesReceived > 0,
    "audio_stream - TTFB under 2s": () => ttfb < 2000,
    "audio_stream - received >1KB": () => bytesReceived > 1024,
  });

  streamConnectSuccess.add(connected);
  streamBytesReceived.add(bytesReceived);

  if (ttfb > 0) {
    streamFirstByte.add(ttfb);
  }

  if (!connected) {
    streamErrors.add(1);
  }

  // Brief pause between reconnections to simulate real client behavior
  sleep(Math.random() * 3 + 2);
}

/**
 * Teardown: Stop playback to clean up server resources.
 */
export function teardown(data) {
  if (!data.adminSession) return;

  const headers = internalHeaders();
  http.post(
    `${BASE_URL}/internal/admin/playlist/stop`,
    withSession(data.adminSession),
    { headers }
  );
  console.log("Teardown: playback stopped");
}

export function handleSummary(data) {
  return {
    stdout: textSummary(data, { indent: " ", enableColors: true }),
    "reports/audio-stream-stress-summary.html": htmlReport(data),
    "reports/audio-stream-stress-summary.json": JSON.stringify(data, null, 2),
  };
}
