#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
REPORTS_DIR="$ROOT_DIR/reports"

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
NC='\033[0m'

mkdir -p "$REPORTS_DIR"

echo -e "${CYAN}========================================${NC}"
echo -e "${CYAN} Music Player Load Test Suite${NC}"
echo -e "${CYAN}========================================${NC}"
echo ""

if ! command -v k6 &> /dev/null; then
  echo -e "${RED}Error: k6 is not installed. Run: brew install k6${NC}"
  exit 1
fi

if ! curl -s http://localhost:3001/health > /dev/null 2>&1; then
  echo -e "${RED}Error: API server not running on port 3001${NC}"
  echo -e "${YELLOW}Start it with: pnpm --filter @music-player/server dev${NC}"
  exit 1
fi

if [ ! -f "$ROOT_DIR/test-sessions.json" ]; then
  echo -e "${YELLOW}No test sessions found. Running seed script...${NC}"
  cd "$ROOT_DIR" && bun run scripts/seed-test-data.ts
fi

# Generate test audio fixture for audio stream stress test (bypasses yt-dlp)
TEST_AUDIO_PATH="${TEST_AUDIO_PATH:-/tmp/k6-test-audio.wav}"
if [ ! -f "$TEST_AUDIO_PATH" ]; then
  echo -e "${YELLOW}Generating test audio fixture...${NC}"
  ffmpeg -f lavfi -i "sine=frequency=440:duration=600" -c:a pcm_s16le -ar 48000 -ac 2 "$TEST_AUDIO_PATH" -y 2>/dev/null
  echo -e "${GREEN}Test audio fixture created: ${TEST_AUDIO_PATH}${NC}"
fi
export TEST_AUDIO_PATH

SCENARIO="${1:-all}"

run_scenario() {
  local name="$1"
  local file="$2"
  local extra_args="${3:-}"

  echo ""
  echo -e "${CYAN}--- Running: ${name} ---${NC}"
  echo -e "${YELLOW}Dashboard: http://127.0.0.1:5665${NC}"
  echo ""

  cd "$ROOT_DIR"
  if k6 run --out "web-dashboard" $extra_args "scenarios/$file"; then
    echo -e "${GREEN}PASS: ${name}${NC}"
    return 0
  else
    echo -e "${RED}FAIL: ${name} (thresholds breached)${NC}"
    return 1
  fi
}

FAILED=0

case "$SCENARIO" in
  smoke)
    run_scenario "Smoke Test" "smoke.js" || FAILED=$((FAILED + 1))
    ;;
  load)
    run_scenario "Load Test" "load.js" || FAILED=$((FAILED + 1))
    ;;
  stress)
    run_scenario "Stress Test" "stress.js" || FAILED=$((FAILED + 1))
    ;;
  spike)
    run_scenario "Spike Test" "spike.js" || FAILED=$((FAILED + 1))
    ;;
  soak)
    run_scenario "Soak Test" "soak.js" || FAILED=$((FAILED + 1))
    ;;
  audio)
    run_scenario "Audio Stream Stress" "audio-stream-stress.js" || FAILED=$((FAILED + 1))
    ;;
  websocket)
    run_scenario "WebSocket Stress" "websocket-stress.js" || FAILED=$((FAILED + 1))
    ;;
  all)
    run_scenario "Smoke Test" "smoke.js" || FAILED=$((FAILED + 1))
    sleep 10
    run_scenario "Load Test" "load.js" || FAILED=$((FAILED + 1))
    sleep 10
    run_scenario "Stress Test" "stress.js" || FAILED=$((FAILED + 1))
    sleep 10
    run_scenario "Spike Test" "spike.js" || FAILED=$((FAILED + 1))
    sleep 10
    run_scenario "WebSocket Stress" "websocket-stress.js" || FAILED=$((FAILED + 1))
    ;;
  *)
    echo -e "${RED}Unknown scenario: $SCENARIO${NC}"
    echo "Usage: $0 [smoke|load|stress|spike|soak|audio|websocket|all]"
    exit 1
    ;;
esac

echo ""
echo -e "${CYAN}========================================${NC}"
echo -e "${CYAN} Results${NC}"
echo -e "${CYAN}========================================${NC}"
echo ""

if [ $FAILED -eq 0 ]; then
  echo -e "${GREEN}All scenarios passed!${NC}"
else
  echo -e "${RED}${FAILED} scenario(s) had threshold breaches.${NC}"
fi

echo ""
echo -e "${CYAN}Reports saved to: ${REPORTS_DIR}/${NC}"
ls -la "$REPORTS_DIR"/*.html 2>/dev/null || echo "  (no HTML reports found)"
