/**
 * Shared k6 configuration: base URL, headers, thresholds.
 *
 * IMPORTANT: The auth middleware reads `session_id` (snake_case) from the JSON body.
 * The `X-Internal-Secret` header authenticates server-to-server calls.
 */

export const BASE_URL = __ENV.BASE_URL || "http://localhost:3001";
export const INTERNAL_SECRET = __ENV.INTERNAL_API_SECRET || "change-me-to-a-random-secret";

/**
 * Build headers for internal API calls.
 * Note: session_id is passed in the request body, NOT as a cookie.
 */
export function internalHeaders() {
  return {
    "Content-Type": "application/json",
    "X-Internal-Secret": INTERNAL_SECRET,
  };
}

/**
 * Build a request body with session_id included.
 * All authenticated endpoints expect { session_id: "..." } in the body.
 */
export function withSession(sessionId, extraFields = {}) {
  return JSON.stringify({ session_id: sessionId, ...extraFields });
}

/**
 * Pool of real YouTube video IDs for add-song tests.
 * These are popular music videos unlikely to become unavailable.
 * Each VU picks from this pool combined with its VU number to reduce duplicates.
 */
export const YOUTUBE_IDS = [
  "dQw4w9WgXcQ", "9bZkp7q19f0", "kJQP7kiw5Fk", "RgKAFK5djSk", "JGwWNGJdvx8",
  "OPf0YbXqDm0", "fJ9rUzIMcZQ", "CevxZvSJLk8", "YQHsXMglC9A", "hT_nvWreIhg",
  "60ItHLz5WEA", "lp-EO5I60KA", "e-ORhEE9VVg", "bo_efYhYU2A", "pRpeEdMmmQ0",
  "DyDfgMOUjCI", "7wtfhZwyrcc", "nfs8NYg7yQM", "JRfuAukYTKg", "SlPhMPnQ58k",
  "PT2_F-1esPk", "QYh6mYIJG2Y", "IcrbM1l_BoI", "3tmd-ClpJxA", "sOnqjkJTMaA",
  "09R8_2nJtjg", "YR5ApYxkU-U", "papuvlVeZg8", "2Vv-BfVoq4g", "Zi_XLOBDo_Y",
  "M11SvDtPBhA", "uelHwf8o7_U", "k2qgadSvNyU", "hLQl3WQQoQ0", "LHCob76kigA",
  "djV11Xbc914", "lWA2pjMjpBs", "KQ6zr6kCPj8", "oRdxUFDoQe0", "HCjNJDNzw8Y",
];

/**
 * Pick a YouTube URL for a given VU to reduce collisions across users.
 * Combines VU number and iteration counter for variety.
 */
export function pickYoutubeUrl(vuId, iteration) {
  const idx = (vuId * 7 + iteration * 13) % YOUTUBE_IDS.length;
  return `https://www.youtube.com/watch?v=${YOUTUBE_IDS[idx]}`;
}

// Smoke thresholds (low VU count, long sleep between iterations)
export const smokeThresholds = {
  http_req_duration: ["p(95)<500", "p(99)<1500"],
  http_req_failed: ["rate<0.01"],
};

// Default thresholds for all scenarios
export const defaultThresholds = {
  http_req_duration: ["p(95)<500", "p(99)<1500"],
  http_req_failed: ["rate<0.05"],
  http_reqs: ["rate>10"],
};

// Lenient thresholds for stress/spike tests
export const stressThresholds = {
  http_req_duration: ["p(95)<1000", "p(99)<3000"],
  http_req_failed: ["rate<0.10"],
  http_reqs: ["rate>5"],
};

// Thresholds for soak tests (long-running stability)
export const soakThresholds = {
  http_req_duration: ["p(95)<500", "p(99)<2000"],
  http_req_failed: ["rate<0.02"],
  http_reqs: ["rate>5"],
};
