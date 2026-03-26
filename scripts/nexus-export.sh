#!/usr/bin/env bash
# Generates two ZIPs (BE + FE) for uploading to gitnexus.vercel.app
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DATE_DIR="$(date '+%Y-%m-%d')"
OUT_DIR="$REPO_ROOT/.nexus/$DATE_DIR"

mkdir -p "$OUT_DIR"
cd "$REPO_ROOT"

# Backend: server + shared (source only)
git archive --format=zip --prefix=server/ -o "$OUT_DIR/be.zip" HEAD \
  -- packages/server/src packages/shared/src \
     packages/server/package.json packages/shared/package.json \
     packages/server/tsconfig.json packages/shared/tsconfig.json

# Frontend: web + shared (source only)
git archive --format=zip --prefix=web/ -o "$OUT_DIR/fe.zip" HEAD \
  -- packages/web/src packages/shared/src \
     packages/web/package.json packages/shared/package.json \
     packages/web/tsconfig.json packages/shared/tsconfig.json

echo ""
echo "Created:"
ls -lh "$OUT_DIR/be.zip"
ls -lh "$OUT_DIR/fe.zip"
echo ""
echo "Upload at: https://gitnexus.vercel.app"
