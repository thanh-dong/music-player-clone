#!/usr/bin/env bash
set -euo pipefail

# Verify context loading after CLAUDE.md overhaul
# Run from monorepo root: bash scripts/verify-context-loading.sh

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

PASS=0
FAIL=0

pass() { echo "  ✅ $1"; PASS=$((PASS + 1)); }
fail() { echo "  ❌ $1"; FAIL=$((FAIL + 1)); }

# ─────────────────────────────────────────────────
echo "Check 1: CLAUDE.md line count <= 100"
LINE_COUNT=$(wc -l < CLAUDE.md | tr -d ' ')
if [ "$LINE_COUNT" -le 100 ]; then
  pass "CLAUDE.md is $LINE_COUNT lines (<= 100)"
else
  fail "CLAUDE.md is $LINE_COUNT lines (expected <= 100)"
fi

# ─────────────────────────────────────────────────
echo "Check 2: No @import or @ directives in CLAUDE.md"
if grep -qE '^@import|^@[a-z]' CLAUDE.md 2>/dev/null; then
  fail "Found @import or @ directives in CLAUDE.md"
else
  pass "No @ directives found in CLAUDE.md"
fi

# ─────────────────────────────────────────────────
echo "Check 3: All 3 reference targets exist"
TARGETS=(
  "docs/architecture.md"
  "docs/code-standards/standards.md"
  "docs/code-standards/validation-checklist.md"
)
ALL_EXIST=true
for target in "${TARGETS[@]}"; do
  if [ ! -f "$target" ]; then
    fail "Missing: $target"
    ALL_EXIST=false
  fi
done
if $ALL_EXIST; then
  pass "All 3 reference targets exist"
fi

# ─────────────────────────────────────────────────
echo "Check 4: Both symlinks resolve"
SKILL_REFS=".claude/skills/music-player-standards/references"
SYMLINKS=(
  "$SKILL_REFS/standards.md"
  "$SKILL_REFS/validation-checklist.md"
)
ALL_RESOLVE=true
for link in "${SYMLINKS[@]}"; do
  if [ ! -L "$link" ]; then
    fail "Not a symlink: $link"
    ALL_RESOLVE=false
  elif [ ! -f "$link" ]; then
    fail "Symlink broken: $link"
    ALL_RESOLVE=false
  fi
done
if $ALL_RESOLVE; then
  pass "Both symlinks resolve correctly"
fi

# ─────────────────────────────────────────────────
echo "Check 5: Global rules have NO --- frontmatter"
GLOBAL_RULES=(
  ".claude/rules/architecture.md"
  ".claude/rules/typescript.md"
  ".claude/rules/validation-checklist.md"
)
NO_FRONTMATTER=true
for rule in "${GLOBAL_RULES[@]}"; do
  FIRST_LINE=$(head -1 "$rule")
  if [ "$FIRST_LINE" = "---" ]; then
    fail "$rule has --- frontmatter (should be global, no frontmatter)"
    NO_FRONTMATTER=false
  fi
done
if $NO_FRONTMATTER; then
  pass "Global rules have no frontmatter"
fi

# ─────────────────────────────────────────────────
echo "Check 6: Scoped rules have valid paths: frontmatter"
SCOPED_RULES=(
  ".claude/rules/server-patterns.md"
  ".claude/rules/react-patterns.md"
)
ALL_SCOPED=true
for rule in "${SCOPED_RULES[@]}"; do
  FIRST_LINE=$(head -1 "$rule")
  if [ "$FIRST_LINE" != "---" ]; then
    fail "$rule missing frontmatter delimiter"
    ALL_SCOPED=false
    continue
  fi
  if ! grep -q '^paths:' "$rule"; then
    fail "$rule missing paths: key"
    ALL_SCOPED=false
  fi
done
if $ALL_SCOPED; then
  pass "Scoped rules have valid paths: frontmatter"
fi

# ─────────────────────────────────────────────────
echo "Check 7: Glob patterns match real files"
SERVER_COUNT=$(find packages/server -name '*.ts' -type f 2>/dev/null | wc -l | tr -d ' ')
WEB_TS_COUNT=$(find packages/web -name '*.ts' -o -name '*.tsx' -type f 2>/dev/null | wc -l | tr -d ' ')
GLOB_OK=true
if [ "$SERVER_COUNT" -eq 0 ]; then
  fail "packages/server/**/*.ts matched 0 files"
  GLOB_OK=false
fi
if [ "$WEB_TS_COUNT" -eq 0 ]; then
  fail "packages/web/**/*.{ts,tsx} matched 0 files"
  GLOB_OK=false
fi
if $GLOB_OK; then
  pass "Server has $SERVER_COUNT .ts files, web has $WEB_TS_COUNT .ts/.tsx files"
fi

# ─────────────────────────────────────────────────
echo "Check 8: SKILL.md has required frontmatter fields"
SKILL=".claude/skills/music-player-standards/SKILL.md"
SKILL_OK=true
for field in "name:" "user-invocable:" "disable-model-invocation:"; do
  if ! grep -q "^$field" "$SKILL"; then
    fail "SKILL.md missing field: $field"
    SKILL_OK=false
  fi
done
if $SKILL_OK; then
  pass "SKILL.md has all required frontmatter fields"
fi

# ─────────────────────────────────────────────────
echo "Check 9: No orphaned references in .claude/"
ORPHANS=()
# Check symlinks
while IFS= read -r link; do
  if [ ! -e "$link" ]; then
    ORPHANS+=("broken symlink: $link")
  fi
done < <(find .claude -type l 2>/dev/null)
# Check markdown link targets in SKILL.md
while IFS= read -r ref; do
  # Resolve relative to SKILL.md directory
  REF_DIR=$(dirname "$SKILL")
  if [ ! -e "$REF_DIR/$ref" ]; then
    ORPHANS+=("dead link in SKILL.md: $ref")
  fi
done < <(grep -oP '\]\(\K[^)]+' "$SKILL" 2>/dev/null || true)
if [ ${#ORPHANS[@]} -eq 0 ]; then
  pass "No orphaned references in .claude/"
else
  for orphan in "${ORPHANS[@]}"; do
    fail "$orphan"
  done
fi

# ─────────────────────────────────────────────────
echo "Check 10: Symlinks survive git stash && git stash pop"
TEMP_FILE=".verify-stash-test"
echo "test" > "$TEMP_FILE"
git add "$TEMP_FILE" 2>/dev/null
git stash push -m "verify-context-loading test" -- "$TEMP_FILE" >/dev/null 2>&1
STASH_OK=true
for link in "${SYMLINKS[@]}"; do
  if [ ! -L "$link" ] || [ ! -f "$link" ]; then
    STASH_OK=false
  fi
done
git stash pop >/dev/null 2>&1 || true
rm -f "$TEMP_FILE"
git reset HEAD "$TEMP_FILE" >/dev/null 2>&1 || true
if $STASH_OK; then
  pass "Symlinks survive git stash round-trip"
else
  fail "Symlinks broken after git stash"
fi

# ─────────────────────────────────────────────────
echo "Check 11: Rule bullets map to standards.md sections"
RULE_FILES=(
  ".claude/rules/architecture.md"
  ".claude/rules/typescript.md"
  ".claude/rules/server-patterns.md"
  ".claude/rules/react-patterns.md"
)
STANDARDS="docs/code-standards/standards.md"
CONSISTENCY_OK=true
for rule in "${RULE_FILES[@]}"; do
  while IFS= read -r header; do
    SECTION=$(echo "$header" | sed 's/^## //')
    if ! grep -qF "## $SECTION" "$STANDARDS"; then
      fail "Section '## $SECTION' from $rule not found in standards.md"
      CONSISTENCY_OK=false
    fi
  done < <(grep '^## ' "$rule")
done
if $CONSISTENCY_OK; then
  pass "All rule sections map to standards.md sections"
fi

# ─────────────────────────────────────────────────
echo ""
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "Results: $PASS passed, $FAIL failed"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"

if [ "$FAIL" -gt 0 ]; then
  exit 1
fi
