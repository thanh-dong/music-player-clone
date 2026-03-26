#!/usr/bin/env bash
# verify-ai-compliance.sh — Grep-based audit of generated code snippets
# Checks that generated code follows loaded rules and avoids anti-patterns.

set -euo pipefail

PASS=0
FAIL=0
TOTAL=0

pass() {
  PASS=$((PASS + 1))
  TOTAL=$((TOTAL + 1))
  printf "  \033[32mPASS\033[0m %s\n" "$1"
}

fail() {
  FAIL=$((FAIL + 1))
  TOTAL=$((TOTAL + 1))
  printf "  \033[31mFAIL\033[0m %s\n" "$1"
}

# Helper: check pattern IS present in file
assert_present() {
  local file="$1" pattern="$2" desc="$3"
  if grep -qE "$pattern" "$file" 2>/dev/null; then
    pass "$desc"
  else
    fail "$desc"
  fi
}

# Helper: check pattern is NOT present in file
assert_absent() {
  local file="$1" pattern="$2" desc="$3"
  if grep -qE "$pattern" "$file" 2>/dev/null; then
    fail "$desc"
  else
    pass "$desc"
  fi
}

echo ""
echo "================================================="
echo "  Compliance Audit — Generated Code Snippets"
echo "================================================="

# ── Test 1: Server Route ────────────────────────────────────────────────

FILE="tmp/gen-server-route.ts"
echo ""
echo "--- Test 1: Server Route ($FILE) ---"

assert_present "$FILE" "new Hono\(\)"                       "Hono sub-app pattern"
assert_present "$FILE" "export \{.*Routes"                   "Sub-app exported for mounting"
assert_present "$FILE" "async function validate"             "validate() tuple-return helper"
assert_present "$FILE" "Promise<\[.*null\] \| \[null"       "validate() returns tuple type"
assert_present "$FILE" 'c\.json\('                           "c.json() response pattern"
assert_present "$FILE" '{ success: false'                    "{ success, error } envelope"
assert_present "$FILE" "400"                                 "HTTP 400 status code"
assert_present "$FILE" "403"                                 "HTTP 403 status code"
assert_present "$FILE" "import type"                         "import type for type-only imports"
assert_present "$FILE" '\.js"'                               ".js extension on relative imports"
assert_present "$FILE" "z\.object"                           "Module-scoped Zod schema"
assert_present "$FILE" "): Promise<"                         "Explicit return type on validate"
assert_absent  "$FILE" ": any"                               "No any type (anti-pattern)"
assert_absent  "$FILE" "fetch\("                             "No raw fetch() in route handler"

# ── Test 2: React Component ─────────────────────────────────────────────

FILE="tmp/gen-track-card.tsx"
echo ""
echo "--- Test 2: React Component ($FILE) ---"

assert_present "$FILE" "interface TrackCardProps"            'Named ${Name}Props interface'
assert_present "$FILE" "}: TrackCardProps"                   "Destructured props in signature"
assert_present "$FILE" "createServerFn"                      "createServerFn pattern"
assert_present "$FILE" "\.inputValidator"                    ".inputValidator() chain"
assert_present "$FILE" "\.handler"                           ".handler() chain"
assert_present "$FILE" "forwardToServer"                     "forwardToServer for writes"
assert_present "$FILE" "Record<"                             "Tailwind variant Record object"
assert_present "$FILE" "return null"                         "Guard clause early return null"
assert_present "$FILE" "import type"                         "import type for type-only imports"
assert_present "$FILE" '\.js"'                               ".js extension on relative imports"
assert_absent  "$FILE" "props\."                             "No props.foo access (anti-pattern)"
assert_absent  "$FILE" ": any"                               "No any type (anti-pattern)"

# ── Test 3: Shared Types ────────────────────────────────────────────────

FILE="tmp/gen-shared-types.ts"
echo ""
echo "--- Test 3: Shared Types ($FILE) ---"

assert_present "$FILE" "type .*="                            "Type alias defined"
assert_present "$FILE" "import type"                         "import type for type-only imports"
assert_present "$FILE" '\.js"'                               ".js extension on relative imports"
assert_present "$FILE" "UPPER_SNAKE"                         "Uses UPPER_SNAKE_CASE constant pattern"
assert_present "$FILE" '): boolean\|): string\|): number\|): Track\|): Playlist' "Explicit return type"
assert_absent  "$FILE" ": any"                               "No any type (anti-pattern)"
assert_absent  "$FILE" "import .* from \"[a-z]"             "No external runtime dependencies"

# ── Test 4: Architecture Cross-Cutting ──────────────────────────────────

FILE="tmp/gen-query-helpers.ts"
echo ""
echo "--- Test 4: Architecture Cross-Cutting ($FILE) ---"

assert_present "$FILE" "import type"                         "import type for type-only imports"
assert_present "$FILE" '\.js"'                               ".js extension on relative imports"
assert_present "$FILE" "useQuery\|queryKey"                  "TanStack Query usage"
assert_present "$FILE" "staleTime"                           "staleTime configured"
assert_absent  "$FILE" ": any"                               "No any type (anti-pattern)"
assert_absent  "$FILE" 'import .* from "bun:sqlite"'         "No bun:sqlite import (web has no DB access)"

# ── Summary ─────────────────────────────────────────────────────────────

echo ""
echo "================================================="
printf "  Results: \033[32m%d passed\033[0m, \033[31m%d failed\033[0m out of %d checks\n" "$PASS" "$FAIL" "$TOTAL"
echo "================================================="

# ── Cleanup ──────────────────────────────────────────────────────────────

rm -f tmp/gen-server-route.ts tmp/gen-track-card.tsx tmp/gen-shared-types.ts tmp/gen-query-helpers.ts
rmdir tmp 2>/dev/null || true
printf "\n  Cleaned up tmp/ generated files.\n"

if [ "$FAIL" -eq 0 ]; then
  printf "\n  \033[32mAll compliance checks passed.\033[0m\n\n"
  exit 0
else
  printf "\n  \033[31m%d compliance check(s) failed.\033[0m\n\n" "$FAIL"
  exit 1
fi
