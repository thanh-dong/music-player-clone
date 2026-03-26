# Load & Stress Testing

Comprehensive load test suite for the Music Player API server using [Grafana k6](https://k6.io/). Tests cover API endpoints, audio streaming, and WebSocket connections with real-time monitoring and HTML report generation.

## Scenarios Overview

| Scenario | Command | VUs | Duration | What It Tests |
|----------|---------|-----|----------|---------------|
| **Smoke** | `pnpm load-test:smoke` | 2 | 30s | All 10 endpoints work correctly (baseline) |
| **Load** | `pnpm load-test:load` | 0-100 | 9min | Normal traffic: 70% browsing, 30% voting/flagging |
| **Stress** | `pnpm load-test:stress` | 0-400 | 20min | Breaking point: vote contention + broadcast storms |
| **Spike** | `pnpm load-test:spike` | 10->300->400 | 8min | Sudden traffic surges + recovery behavior |
| **Soak** | `pnpm load-test:soak` | 40 | 34min | Memory leaks, WAL growth, latency drift |
| **Audio Stream** | `pnpm load-test:audio` | 0-1000 | 9min | Audio broadcast bottleneck (no client limit) |
| **WebSocket** | `pnpm load-test:websocket` | 0-300 | 7min | Socket.IO concurrent connections |

## Prerequisites

```bash
# Install k6
brew install k6

# Verify installation
k6 version
```

## Quick Start (Docker -- Recommended)

One command runs everything: builds the server in Docker, seeds test data, runs k6 on the host, and cleans up.

```bash
# Run smoke test (default)
pnpm load-test:docker

# Run a specific scenario
pnpm load-test:docker load
pnpm load-test:docker stress
pnpm load-test:docker spike
pnpm load-test:docker soak
pnpm load-test:docker audio
pnpm load-test:docker websocket
pnpm load-test:docker all
```

### Passing Extra k6 Arguments

Override VUs, duration, stages, or any k6 flag by appending `--` followed by arguments:

```bash
# Override VUs and duration (works for constant-vus scenarios)
pnpm load-test:docker stress -- --vus 400 --duration 15m

# Override ramping stages (for ramping-vus scenarios like audio/stress)
pnpm load-test:docker audio -- --stage 30s:100 --stage 1m:100 --stage 10s:0

# Pass k6 environment variables
pnpm load-test:docker smoke -- -e BASE_URL=http://host.docker.internal:3001

# Combine multiple overrides
pnpm load-test:docker load -- --vus 50 --duration 5m -e INTERNAL_API_SECRET=my-secret
```

> **Note:** Scenarios using `ramping-vus` (stress, spike, audio, soak) define stages in the script. The `--vus` and `--duration` flags only work if the scenario uses `constant-vus` or `per-vu-iterations` executor. To override ramp-up behavior, use `--stage` instead.

### What It Does

1. Creates `.env.loadtest` from `.env` with `DATABASE_PATH` pointing to `data/load-test.db`
2. Seeds test data if `test-sessions.json` doesn't exist
3. Builds and starts the API server in a Docker container (`oven/bun:1`, includes ffmpeg + test audio fixture)
4. Runs k6 on the host against `http://localhost:3001`
5. Stops the container and removes `.env.loadtest` on exit

The container uses a volume mount for `data/` so the seeded DB is shared between host and container.

## Manual Setup (Without Docker)

### 1. Seed Test Data

Creates 200 test users and 400 songs in an isolated database (`data/load-test.db`), separate from your dev DB.

```bash
cd packages/load-test
bun run scripts/seed-test-data.ts
```

Expected output: `Seeded 200 users with 400 songs` + `test-sessions.json` created.

### 2. Start the API Server with Load-Test Database

In a **separate terminal**:

```bash
# From the project root, create a temporary env file pointing to load-test DB
sed 's|DATABASE_PATH=./data/music-player.db|DATABASE_PATH=./data/load-test.db|' .env > .env.loadtest

# Start the server
bun --env-file=.env.loadtest packages/server/src/index.ts
```

Verify: `curl http://localhost:3001/health` should return `{"status":"ok"}`.

### 3. Run the Smoke Test (Recommended First Run)

```bash
cd packages/load-test
k6 run --out web-dashboard scenarios/smoke.js
```

- Real-time dashboard opens at **http://127.0.0.1:5665**
- HTML report saved to `reports/smoke-summary.html`
- All 20 checks should show green

### 4. Run Heavier Scenarios

```bash
# Normal traffic simulation (9 minutes)
k6 run --out web-dashboard scenarios/load.js

# Find the breaking point (20 minutes)
k6 run --out web-dashboard scenarios/stress.js

# Sudden traffic spike (8 minutes)
k6 run --out web-dashboard scenarios/spike.js
```

## Quick Test Runs (Shortened Duration)

Override duration and VUs for faster feedback:

```bash
# Stress test for 1 minute with 20 VUs (local)
k6 run --out web-dashboard --duration 1m --vus 20 scenarios/stress.js

# Load test for 2 minutes with 10 VUs (local)
k6 run --out web-dashboard --duration 2m --vus 10 scenarios/load.js

# Same overrides via Docker
pnpm load-test:docker stress -- --duration 1m --vus 20
pnpm load-test:docker load -- --duration 2m --vus 10

# Quick audio stream test: 100 clients for 1 minute
pnpm load-test:docker audio -- --stage 10s:100 --stage 1m:100 --stage 10s:0
```

## Using the Orchestration Runner

Runs scenarios with automatic prerequisite checks (k6 installed, server running, data seeded):

```bash
# Run all scenarios sequentially (smoke -> load -> stress -> spike -> websocket)
./packages/load-test/scripts/run-all.sh all

# Run a single scenario
./packages/load-test/scripts/run-all.sh smoke
./packages/load-test/scripts/run-all.sh stress
./packages/load-test/scripts/run-all.sh spike
./packages/load-test/scripts/run-all.sh soak
./packages/load-test/scripts/run-all.sh audio
./packages/load-test/scripts/run-all.sh websocket
```

## Reading the Results

### Real-Time Dashboard

Watch live at **http://127.0.0.1:5665** during any test run:

- **RPS** -- requests per second
- **Response times** -- p50, p95, p99 percentiles
- **Error rate** -- percentage of failed requests
- **Active VUs** -- current virtual user count
- **Custom metrics** -- degraded_responses, spike_errors, stream_connections

### HTML Reports

After each test, open the generated report:

```bash
open packages/load-test/reports/smoke-summary.html
open packages/load-test/reports/load-summary.html
open packages/load-test/reports/stress-summary.html
open packages/load-test/reports/spike-summary.html
open packages/load-test/reports/soak-summary.html
```

### Pass/Fail Thresholds

Each scenario has built-in thresholds. If breached, k6 exits with code 99:

| Metric | Smoke / Load | Stress / Spike | Soak |
|--------|-------------|---------------|------|
| p95 latency | < 500ms | < 1000ms | < 500ms |
| p99 latency | < 1500ms | < 3000ms | < 2000ms |
| Error rate | < 5% | < 10% | < 2% |

## Special Scenarios

### Audio Stream Stress Test

The test automatically starts playback using a local test audio fixture (no yt-dlp or YouTube access needed). It uses the `source_url` override on the internal play-song endpoint to feed FFmpeg a pre-generated WAV file.

```bash
# Full test: ramps to 1000 concurrent streaming clients over 9 minutes
pnpm load-test:docker audio

# Quick test: 100 clients for 1 minute
pnpm load-test:docker audio -- --stage 10s:100 --stage 1m:100 --stage 10s:0

# Local (without Docker) — generate test fixture first:
ffmpeg -f lavfi -i "sine=frequency=440:duration=600" -c:a pcm_s16le -ar 48000 -ac 2 /tmp/k6-test-audio.wav -y
k6 run --out web-dashboard scenarios/audio-stream-stress.js
```

The server broadcasts ~4KB Ogg Opus chunks every 200ms to ALL clients with no cap. At 1000 clients, that's ~20MB/s total network I/O.

### Soak Test (Long-Running Stability)

Takes 34 minutes. Best run while monitoring server resources in a separate terminal:

```bash
# Monitor server memory usage
watch -n 5 'ps aux | grep bun | grep -v grep'

# Monitor WAL file growth
watch -n 10 'ls -la data/load-test.db*'

# Run the soak test
k6 run --out web-dashboard scenarios/soak.js
```

Watch for:
- RSS memory growing steadily (memory leak)
- WAL file growing unbounded
- Socket.IO connection count not dropping after disconnects
- Response times increasing over time (latency drift)

## Known Bottlenecks

These are identified from code analysis and should be validated by test results:

1. **`getRankedSongs()`** -- O(N log N) GROUP BY query fires on every vote toggle and song add. With 400 songs + 50 concurrent voters, this is the #1 DB bottleneck.
2. **Audio broadcast** -- ~4KB Ogg chunks sent to ALL connected clients every 200ms, no client limit. At 1000 clients = ~20MB/s total network I/O.
3. **Session validation** -- JOIN query on every authenticated request, no caching or rate limiting.
4. **Queue broadcasts** -- fire on every vote without debounce (only leaderboard is debounced at 500ms).
5. **YouTube API calls** -- sequential per song add with 60s timeout + yt-dlp spawn + 3 Socket.IO broadcasts.

## Endpoint Coverage Matrix

| Endpoint | Smoke | Load | Stress | Spike | Soak | WebSocket |
|----------|:-----:|:----:|:------:|:-----:|:----:|:---------:|
| Health check | x | | | | x | |
| Auth (session validation) | x | x | x | x | x | |
| Playlist / queue | x | x | x | x | x | |
| Dashboard stats | x | x | x | x | x | |
| **Add song** (+ YT fetch) | x | x | x | x | x | x |
| Vote toggle (+ broadcast) | | x | x | x | x | |
| Flag song (+ suspension) | | x | x | | | |
| Leaderboard rankings | x | x | x | | x | |
| Achievements | x | x | x | | | |
| Skip status | x | x | x | | | |
| History | x | x | | | x | |
| Now playing | x | x | | x | | |
| Songs today count | x | x | | | | |
| Audio stream (Ogg Opus) | | | | | | |
| Socket.IO connections | | | | | | x |

*Audio stream has a dedicated standalone scenario (`audio-stream-stress.js`).*

## Environment Variables

Override defaults by passing `-e` to k6:

```bash
# Custom server URL
k6 run -e BASE_URL=http://192.168.1.100:3001 scenarios/smoke.js

# Custom API secret
k6 run -e INTERNAL_API_SECRET=my-secret scenarios/smoke.js

# Custom WebSocket URL
k6 run -e WS_URL=ws://192.168.1.100:3001 scenarios/websocket-stress.js
```

Default values:

```
BASE_URL=http://localhost:3001
INTERNAL_API_SECRET=change-me-to-a-random-secret
WS_URL=ws://localhost:3001
DATABASE_PATH=data/load-test.db
```

## Cleanup

```bash
# Remove test data from database
pnpm load-test:clean

# Or delete the isolated load-test DB entirely
rm -f data/load-test.db*

# Remove temp env file
rm -f .env.loadtest
```

## File Structure

```
packages/load-test/
  helpers/
    config.js          # Base URL, headers, withSession(), threshold presets
    checks.js          # checkSuccess(), checkHealth(), custom k6 metrics
  scenarios/
    smoke.js           # 2 VUs, 30s -- baseline validation
    load.js            # 0-100 VUs, 9min -- normal traffic
    stress.js          # 0-400 VUs, 20min -- breaking point
    spike.js           # 10->300->400 VUs, 8min -- traffic surge
    soak.js            # 40 VUs, 34min -- long-running stability
    audio-stream-stress.js  # 0-1000 clients, 9min -- streaming
    websocket-stress.js     # 0-300 connections, 7min -- Socket.IO
  scripts/
    seed-test-data.ts  # Create 200 users + 400 songs
    cleanup-test-data.ts  # Remove load test data
    docker-run.sh      # Docker orchestration (build, seed, run, cleanup)
    run-all.sh         # Host-based orchestration runner
  reports/             # Generated HTML + JSON reports (gitignored)
  test-sessions.json   # Generated session data for k6 (gitignored)
  package.json

# Docker files (project root)
Dockerfile.loadtest            # API server image (oven/bun:1 + ffmpeg + test audio fixture)
docker-compose.loadtest.yml    # Compose config with healthcheck
```
