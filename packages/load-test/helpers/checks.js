/**
 * Reusable k6 check functions for API responses.
 */
import { check } from "k6";
import http from "k6/http";
import { Counter, Trend, Rate } from "k6/metrics";

// Custom metrics visible in dashboard and reports
export const errorCounter = new Counter("custom_errors");
export const apiLatency = new Trend("custom_api_latency", true);
export const degradedResponses = new Counter("degraded_responses");
export const successRate = new Rate("custom_success_rate");

/**
 * Check that response has status 200 and { success: true } envelope.
 */
export function checkSuccess(res, name) {
  const passed = check(res, {
    [`${name} - status 200`]: (r) => r.status === 200,
    [`${name} - success true`]: (r) => {
      try {
        return r.json().success === true;
      } catch {
        return false;
      }
    },
  });

  apiLatency.add(res.timings.duration);
  successRate.add(passed);

  if (!passed) {
    errorCounter.add(1);
  }
  if (res.timings.duration > 1000) {
    degradedResponses.add(1);
  }

  return passed;
}

/**
 * Check health endpoint (returns { status: "ok" }, not { success: true }).
 */
export function checkHealth(res) {
  const passed = check(res, {
    "health - status 200": (r) => r.status === 200,
    "health - status ok": (r) => {
      try {
        return r.json().status === "ok";
      } catch {
        return false;
      }
    },
  });

  apiLatency.add(res.timings.duration);
  return passed;
}

/**
 * Check any HTTP status code.
 */
export function checkStatus(res, name, expectedStatus = 200) {
  return check(res, {
    [`${name} - status ${expectedStatus}`]: (r) => r.status === expectedStatus,
  });
}

/**
 * Expected statuses for add-song: 200 (added), 400 (bad URL/not found), 409 (duplicate/limit).
 * Tells k6 not to count these as http_req_failed.
 */
export const addSongResponseParams = {
  responseType: "text",
  responseCallback: http.expectedStatuses(200, 400, 409),
};

/**
 * Check songs/add response: 200 (added), 409 (duplicate/limit/blacklisted), or 400 (bad URL/not found).
 * All are valid handled responses. Only 5xx counts as failure.
 */
export function checkAddSong(res) {
  const passed = check(res, {
    "songs/add - no server error": (r) => r.status < 500,
    "songs/add - valid response": (r) => {
      try {
        const body = JSON.parse(r.body);
        return typeof body.success === "boolean";
      } catch {
        return false;
      }
    },
  });

  apiLatency.add(res.timings.duration);

  if (res.status >= 500) {
    errorCounter.add(1);
  }
  if (res.timings.duration > 1000) {
    degradedResponses.add(1);
  }

  return passed;
}
