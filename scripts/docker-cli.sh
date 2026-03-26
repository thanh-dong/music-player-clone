#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CONFIG_DIR="${DOCKER_CONFIG:-${ROOT_DIR}/.docker-config}"

if [ -x "/Applications/Docker.app/Contents/Resources/bin/docker" ]; then
  DOCKER_BIN="/Applications/Docker.app/Contents/Resources/bin/docker"
elif command -v docker >/dev/null 2>&1; then
  DOCKER_BIN="$(command -v docker)"
else
  echo "Docker CLI not found." >&2
  exit 1
fi

mkdir -p "${CONFIG_DIR}/cli-plugins"

for plugin in docker-compose docker-buildx; do
  src="${HOME}/.docker/cli-plugins/${plugin}"
  dst="${CONFIG_DIR}/cli-plugins/${plugin}"
  if [[ -x "${src}" && ! -e "${dst}" ]]; then
    ln -s "${src}" "${dst}"
  fi
done

export DOCKER_CONFIG="${CONFIG_DIR}"
exec "${DOCKER_BIN}" "$@"
