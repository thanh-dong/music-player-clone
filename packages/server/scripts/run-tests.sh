#!/usr/bin/env bash
# Run each server test file in its own bun process to avoid shared DB state.
# bun:test shares a single SQLite DB across all files when run together,
# causing test pollution. This script isolates each file with its own DB.

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
SERVER_DIR="$(dirname "$SCRIPT_DIR")"
REPO_ROOT="$(dirname "$(dirname "$SERVER_DIR")")"
EXIT_CODE=0

# Source .env from repo root if it exists (provides INTERNAL_API_SECRET, SLACK_* etc.)
if [ -f "$REPO_ROOT/.env" ]; then
  set -a
  source "$REPO_ROOT/.env"
  set +a
fi
PASSED=0
FAILED=0
TOTAL=0

# Use a temp directory for per-file databases
TEST_DB_DIR=$(mktemp -d)
trap 'rm -rf "$TEST_DB_DIR"' EXIT

echo "Running server test files..."
echo ""

while IFS= read -r file; do
  TOTAL=$((TOTAL + 1))
  REL_PATH="${file#"$SERVER_DIR"/}"

  # Give each test file its own isolated database
  DB_FILE="$TEST_DB_DIR/test-${TOTAL}.db"
  OUTPUT=$(DATABASE_PATH="$DB_FILE" bun test "$file" 2>&1)
  STATUS=$?

  if [ $STATUS -eq 0 ]; then
    PASSED=$((PASSED + 1))
    echo "  PASS  $REL_PATH"
  else
    FAILED=$((FAILED + 1))
    EXIT_CODE=1
    echo "  FAIL  $REL_PATH"
    # Show test assertion failures
    FAIL_LINES=$(echo "$OUTPUT" | grep -E "\(fail\)" | head -5)
    if [ -n "$FAIL_LINES" ]; then
      echo "$FAIL_LINES" | sed 's/^/    /'
    else
      # No assertion failures — show last 10 lines for crash diagnostics
      echo "$OUTPUT" | tail -10 | sed 's/^/    /'
    fi
  fi
done < <(find "$SERVER_DIR/src" -name "*.test.ts" | sort)

echo ""
echo "Results: $PASSED passed, $FAILED failed, $TOTAL total"
exit $EXIT_CODE
