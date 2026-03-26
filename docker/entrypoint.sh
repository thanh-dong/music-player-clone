#!/usr/bin/env bash
set -euo pipefail

mkdir -p /etc/nginx/certs
if [ ! -f /etc/nginx/certs/server.crt ] || [ ! -f /etc/nginx/certs/server.key ]; then
  CERT_IP="${CERT_IP:-${BIND_IP:-127.0.0.1}}"
  openssl req -x509 -nodes -newkey rsa:2048 -sha256 -days 365 \
    -subj "/CN=${CERT_IP}" \
    -addext "subjectAltName=IP:${CERT_IP},IP:127.0.0.1,DNS:localhost" \
    -keyout /etc/nginx/certs/server.key \
    -out /etc/nginx/certs/server.crt
fi

BUN_JSC_forceRAMSize=536870912 bun /app/packages/server/dist/index.js &
SERVER_PID=$!

NODE_OPTIONS="--max-old-space-size=512" HOST=0.0.0.0 PORT=3100 pnpm --filter @music-player/web start &
WEB_PID=$!

cleanup() {
  kill "$SERVER_PID" "$WEB_PID" 2>/dev/null || true
}

trap cleanup SIGINT SIGTERM

nginx -g "daemon off;" &
NGINX_PID=$!

wait -n "$SERVER_PID" "$WEB_PID" "$NGINX_PID"
cleanup
kill "$NGINX_PID" 2>/dev/null || true
wait "$NGINX_PID" 2>/dev/null || true
