# Task 48 — Dokploy CD Deployment

**Phase:** 6 — Deployment
**Depends on:** —
**Branch:** `feat/48-dokploy-deployment`

---

## Goal

Create production Docker Compose deployment files for Dokploy. Dokploy's Traefik reverse proxy handles TLS termination, so the container serves plain HTTP. Existing local dev files (docker-compose.yml, nginx.conf, entrypoint.sh) remain untouched.

---

## New Files

### `docker-compose.dokploy.yml`
- Builds from existing Dockerfile
- No host port binding (Traefik routes internally)
- Persistent volume `./data:/app/data` for SQLite
- Build args for Vite env vars (VITE_SERVER_URL, VITE_SLACK_CLIENT_ID, VITE_SLACK_REDIRECT_URI)
- Runtime env vars via `env_file: .env`
- Health check: `curl -f http://localhost:3000/health` every 30s, 10s timeout, 3 retries, 40s start period
- Placeholder domain in Traefik labels (configured via Dokploy UI)
- `restart: unless-stopped`

### `docker/nginx-dokploy.conf`
- Identical routing to `docker/nginx.conf` (internal, socket.io, audio, slack, health, default)
- Listens on plain HTTP port 3000 (no SSL)
- No ssl_certificate directives

### `docker/entrypoint-dokploy.sh`
- No self-signed cert generation
- Starts bun server, web app, and nginx (same process management)
- Uses nginx-dokploy.conf

---

## Acceptance Criteria

- [ ] `docker-compose.dokploy.yml` builds and runs using existing Dockerfile
- [ ] `nginx-dokploy.conf` listens on HTTP port 3000 with same routing rules
- [ ] `entrypoint-dokploy.sh` skips cert generation, starts all three processes
- [ ] Health check configured and hits `/health` endpoint
- [ ] Existing dev files (docker-compose.yml, nginx.conf, entrypoint.sh) unchanged
- [ ] Volume mount for SQLite data persistence
