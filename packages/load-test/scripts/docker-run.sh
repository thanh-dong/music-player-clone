#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
LOAD_TEST_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
PROJECT_ROOT="$(cd "$LOAD_TEST_DIR/../.." && pwd)"

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
NC='\033[0m'

SCENARIO="${1:-smoke}"
shift || true
# Strip leading "--" separator (pnpm passes it to separate script args)
if [ "${1:-}" = "--" ]; then shift; fi
K6_EXTRA_ARGS="$*"
COMPOSE_FILE="$PROJECT_ROOT/docker-compose.loadtest.yml"

echo -e "${CYAN}========================================${NC}"
echo -e "${CYAN} Load Test (Docker)${NC}"
echo -e "${CYAN}========================================${NC}"
echo ""

# --- Prerequisites ---

if ! command -v docker &> /dev/null; then
  echo -e "${RED}Error: docker is not installed${NC}"
  exit 1
fi

if ! command -v k6 &> /dev/null; then
  echo -e "${RED}Error: k6 is not installed. Run: brew install k6${NC}"
  exit 1
fi

# --- Create .env.loadtest if needed ---

ENV_LOADTEST="$PROJECT_ROOT/.env.loadtest"
if [ ! -f "$ENV_LOADTEST" ]; then
  if [ ! -f "$PROJECT_ROOT/.env" ]; then
    echo -e "${RED}Error: .env file not found at project root${NC}"
    exit 1
  fi
  echo -e "${YELLOW}Creating .env.loadtest from .env...${NC}"
  sed 's|DATABASE_PATH=.*|DATABASE_PATH=/app/data/load-test.db|' "$PROJECT_ROOT/.env" > "$ENV_LOADTEST"
fi

# --- Seed test data ---

if [ ! -f "$LOAD_TEST_DIR/test-sessions.json" ]; then
  echo -e "${YELLOW}Seeding test data...${NC}"
  cd "$LOAD_TEST_DIR" && bun run scripts/seed-test-data.ts
fi

# --- Build and start container ---

echo -e "${CYAN}Building and starting API server container...${NC}"
docker compose -f "$COMPOSE_FILE" up -d --build --wait

echo -e "${GREEN}API server is running in Docker${NC}"
echo ""

# --- Run k6 ---

cleanup() {
  echo ""
  echo -e "${CYAN}Stopping container...${NC}"
  docker compose -f "$COMPOSE_FILE" down
  rm -f "$ENV_LOADTEST"
}
trap cleanup EXIT

cd "$LOAD_TEST_DIR"
mkdir -p reports

# For audio stream stress test: the test audio fixture lives inside the container
# at /tmp/k6-test-audio.ogg (generated during docker build).
export TEST_AUDIO_PATH="/tmp/k6-test-audio.wav"

FAILED=0

run_scenario() {
  local name="$1"
  local file="$2"
  local extra_args="${3:-}"

  echo ""
  echo -e "${CYAN}--- Running: ${name} ---${NC}"
  echo -e "${YELLOW}Dashboard: http://127.0.0.1:5665${NC}"
  echo ""

  if k6 run --out "web-dashboard" $extra_args "scenarios/$file"; then
    echo -e "${GREEN}PASS: ${name}${NC}"
    return 0
  else
    echo -e "${RED}FAIL: ${name} (thresholds breached)${NC}"
    return 1
  fi
}

case "$SCENARIO" in
  smoke)
    run_scenario "Smoke Test" "smoke.js" "$K6_EXTRA_ARGS" || FAILED=$((FAILED + 1))
    ;;
  load)
    run_scenario "Load Test" "load.js" "$K6_EXTRA_ARGS" || FAILED=$((FAILED + 1))
    ;;
  stress)
    run_scenario "Stress Test" "stress.js" "$K6_EXTRA_ARGS" || FAILED=$((FAILED + 1))
    ;;
  spike)
    run_scenario "Spike Test" "spike.js" "$K6_EXTRA_ARGS" || FAILED=$((FAILED + 1))
    ;;
  soak)
    run_scenario "Soak Test" "soak.js" "$K6_EXTRA_ARGS" || FAILED=$((FAILED + 1))
    ;;
  audio)
    run_scenario "Audio Stream Stress" "audio-stream-stress.js" "$K6_EXTRA_ARGS" || FAILED=$((FAILED + 1))
    ;;
  websocket)
    run_scenario "WebSocket Stress" "websocket-stress.js" "$K6_EXTRA_ARGS" || FAILED=$((FAILED + 1))
    ;;
  all)
    run_scenario "Smoke Test" "smoke.js" "$K6_EXTRA_ARGS" || FAILED=$((FAILED + 1))
    sleep 5
    run_scenario "Load Test" "load.js" "$K6_EXTRA_ARGS" || FAILED=$((FAILED + 1))
    sleep 5
    run_scenario "Stress Test" "stress.js" "$K6_EXTRA_ARGS" || FAILED=$((FAILED + 1))
    sleep 5
    run_scenario "Spike Test" "spike.js" "$K6_EXTRA_ARGS" || FAILED=$((FAILED + 1))
    sleep 5
    run_scenario "WebSocket Stress" "websocket-stress.js" "$K6_EXTRA_ARGS" || FAILED=$((FAILED + 1))
    ;;
  *)
    echo -e "${RED}Unknown scenario: $SCENARIO${NC}"
    echo "Usage: $0 [smoke|load|stress|spike|soak|audio|websocket|all] [k6 args...]"
    exit 1
    ;;
esac

echo ""
echo -e "${CYAN}========================================${NC}"
if [ $FAILED -eq 0 ]; then
  echo -e "${GREEN}All scenarios passed!${NC}"
else
  echo -e "${RED}${FAILED} scenario(s) had threshold breaches.${NC}"
fi
echo -e "${CYAN}Reports: ${LOAD_TEST_DIR}/reports/${NC}"
echo -e "${CYAN}========================================${NC}"
