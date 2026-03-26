/**
 * WebSocket/Socket.IO stress test: Tests concurrent Socket.IO connections.
 * Simulates many clients connecting, staying alive, and receiving real-time events.
 *
 * Run: k6 run --out web-dashboard scenarios/websocket-stress.js
 */
import { WebSocket } from "k6/experimental/websockets";
import { setTimeout } from "k6/experimental/timers";
import http from "k6/http";
import { Counter, Trend, Rate } from "k6/metrics";
import { check, sleep } from "k6";
import { textSummary } from "https://jslib.k6.io/k6-summary/0.1.0/index.js";
import { htmlReport } from "https://raw.githubusercontent.com/benc-uk/k6-reporter/main/dist/bundle.js";
import { BASE_URL, internalHeaders, withSession, pickYoutubeUrl } from "../helpers/config.js";
import { checkAddSong, addSongResponseParams } from "../helpers/checks.js";

const WS_URL = __ENV.WS_URL || "ws://localhost:3001";
const sessions = JSON.parse(open("../test-sessions.json"));

const wsConnections = new Counter("ws_connections");
const wsErrors = new Counter("ws_connection_errors");
const wsMessageLatency = new Trend("ws_message_latency", true);
const wsConnectSuccess = new Rate("ws_connect_success");
const wsMessagesReceived = new Counter("ws_messages_received");

export const options = {
  scenarios: {
    websocket_ramp: {
      executor: "ramping-vus",
      startVUs: 0,
      stages: [
        { duration: "30s", target: 50 },
        { duration: "2m", target: 100 },
        { duration: "2m", target: 200 },
        { duration: "1m", target: 300 },
        { duration: "1m", target: 0 },
      ],
      exec: "websocketScenario",
    },
    add_songs: {
      executor: "ramping-vus",
      startVUs: 0,
      stages: [
        { duration: "30s", target: 5 },
        { duration: "4m", target: 10 },
        { duration: "2m", target: 0 },
      ],
      exec: "addSongScenario",
    },
  },
  thresholds: {
    ws_connect_success: ["rate>0.95"],
    ws_connection_errors: ["count<20"],
  },
};

export function addSongScenario() {
  const user = sessions[__VU % sessions.length];
  const headers = internalHeaders();

  const addRes = http.post(
    `${BASE_URL}/internal/songs/add`,
    withSession(user.sessionId, { youtube_url: pickYoutubeUrl(__VU, __ITER) }),
    { headers, tags: { endpoint: "songs_add" }, ...addSongResponseParams }
  );
  checkAddSong(addRes);

  sleep(Math.random() * 5 + 3);
}

export function websocketScenario() {
  const url = `${WS_URL}/socket.io/?EIO=4&transport=websocket`;

  const ws = new WebSocket(url);
  const connectStart = Date.now();

  ws.onopen = () => {
    wsConnections.add(1);
    wsConnectSuccess.add(true);
    wsMessageLatency.add(Date.now() - connectStart);

    // Engine.IO ping every 25s to keep alive
    const pingInterval = setInterval(() => {
      try {
        ws.send("2");
      } catch {
        clearInterval(pingInterval);
      }
    }, 25000);

    // Stay connected for 30-60s to simulate real client session
    const holdTime = Math.random() * 30000 + 30000;
    setTimeout(() => {
      clearInterval(pingInterval);
      ws.close();
    }, holdTime);
  };

  ws.onmessage = (msg) => {
    wsMessagesReceived.add(1);
    const data = msg.data;
    if (typeof data === "string") {
      if (data.startsWith("0")) {
        check(data, { "ws_handshake_received": (d) => d.startsWith("0{") });
      }
      // Socket.IO event messages start with "4" prefix (Engine.IO message type)
      if (data.startsWith("4")) {
        check(data, { "ws_event_received": () => true });
      }
    }
  };

  ws.onerror = () => {
    wsErrors.add(1);
    wsConnectSuccess.add(false);
  };

  ws.onclose = () => {};
}

export function handleSummary(data) {
  return {
    stdout: textSummary(data, { indent: " ", enableColors: true }),
    "reports/websocket-stress-summary.html": htmlReport(data),
    "reports/websocket-stress-summary.json": JSON.stringify(data, null, 2),
  };
}
