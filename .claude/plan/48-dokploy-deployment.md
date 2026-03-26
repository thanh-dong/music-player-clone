# Dokploy CD Deployment — Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** Create production Docker Compose deployment files for Dokploy with Traefik TLS termination, keeping existing dev files untouched.

**Architecture:** The existing Dockerfile builds the image with nginx.conf and entrypoint.sh baked in. The Dokploy compose file uses volume mounts to override these with HTTP-only variants at runtime — no Dockerfile changes needed. Traefik handles TLS externally; nginx inside the container listens on plain HTTP port 3000.

**Tech Stack:** Docker Compose, nginx, bash, Traefik labels

---

### Task 1: Create HTTP-only nginx config

**Files:**
- Create: `docker/nginx-dokploy.conf`

**Step 1: Create the file**

Create `docker/nginx-dokploy.conf` — identical to `docker/nginx.conf` but with plain HTTP instead of SSL:

```nginx
worker_processes auto;
worker_rlimit_nofile 8192;

events {
  worker_connections 4096;
}

http {
  server {
    listen 3000;
    server_name _;

    location /internal/ {
      return 403;
    }

    location /socket.io/ {
      proxy_pass http://127.0.0.1:3001/socket.io/;
      proxy_http_version 1.1;
      proxy_set_header Upgrade $http_upgrade;
      proxy_set_header Connection "upgrade";
      proxy_set_header Host $host;
    }

    location /audio/ {
      proxy_pass http://127.0.0.1:3001/audio/;
      proxy_http_version 1.1;
      proxy_set_header Host $host;
      proxy_buffering off;
      proxy_request_buffering off;
      proxy_read_timeout 600s;
    }

    location /slack/ {
      proxy_pass http://127.0.0.1:3001/slack/;
      proxy_set_header Host $host;
    }

    location /health {
      proxy_pass http://127.0.0.1:3001/health;
      proxy_set_header Host $host;
    }

    location / {
      proxy_pass http://127.0.0.1:3100;
      proxy_set_header Host $host;
      proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
      proxy_set_header X-Forwarded-Proto $scheme;
      proxy_read_timeout 300s;
    }
  }
}
```

**Step 2: Commit**

```bash
git add docker/nginx-dokploy.conf
git commit -m "feat(deploy): add HTTP-only nginx config for Dokploy"
```

---

### Task 2: Create simplified entrypoint

**Files:**
- Create: `docker/entrypoint-dokploy.sh`

**Step 1: Create the file**

Create `docker/entrypoint-dokploy.sh` — same process management as `docker/entrypoint.sh` but without self-signed cert generation:

```bash
#!/usr/bin/env bash
set -euo pipefail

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
```

**Step 2: Make it executable and commit**

```bash
chmod +x docker/entrypoint-dokploy.sh
git add docker/entrypoint-dokploy.sh
git commit -m "feat(deploy): add simplified entrypoint for Dokploy (no TLS)"
```

---

### Task 3: Create Dokploy docker-compose file

**Files:**
- Create: `docker-compose.dokploy.yml`

**Step 1: Create the file**

Create `docker-compose.dokploy.yml`:

```yaml
services:
  silentiumfm:
    build:
      context: .
      dockerfile: Dockerfile
      args:
        VITE_SERVER_URL: "${VITE_SERVER_URL:-}"
        VITE_SLACK_CLIENT_ID: "${VITE_SLACK_CLIENT_ID:-}"
        VITE_SLACK_REDIRECT_URI: "${VITE_SLACK_REDIRECT_URI:-}"
    env_file:
      - .env
    environment:
      WEB_APP_URL: "${WEB_APP_URL:-}"
      SLACK_REDIRECT_URI: "${SLACK_REDIRECT_URI:-}"
    volumes:
      - ./data:/app/data
      - ./docker/nginx-dokploy.conf:/etc/nginx/nginx.conf:ro
      - ./docker/entrypoint-dokploy.sh:/entrypoint.sh:ro
    expose:
      - "3000"
    healthcheck:
      test: ["CMD", "curl", "-f", "http://localhost:3000/health"]
      interval: 30s
      timeout: 10s
      retries: 3
      start_period: 40s
    restart: unless-stopped
```

Key differences from `docker-compose.yml`:
- **No `ports`** — uses `expose` instead; Traefik routes traffic via Docker network
- **No `BIND_IP` / `CERT_IP`** — not needed, Traefik handles TLS
- **Volume mounts** override the baked-in nginx.conf and entrypoint.sh with HTTP-only variants
- **Health check** added for Dokploy monitoring
- **No default values** for URLs — these must be set in Dokploy's env config

**Step 2: Commit**

```bash
git add docker-compose.dokploy.yml
git commit -m "feat(deploy): add docker-compose.dokploy.yml for Dokploy CD"
```

---

### Task 4: Verify existing files unchanged

**Step 1: Verify no changes to dev files**

```bash
git diff docker/nginx.conf docker/entrypoint.sh docker-compose.yml Dockerfile
```

Expected: No output (no changes to existing files).

**Step 2: Verify all new files are committed**

```bash
git status
```

Expected: Clean working tree.

**Step 3: Verify file structure**

```bash
ls -la docker-compose.dokploy.yml docker/nginx-dokploy.conf docker/entrypoint-dokploy.sh
```

Expected: All three files exist with correct permissions (entrypoint is executable).
