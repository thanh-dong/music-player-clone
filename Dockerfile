FROM node:20-bookworm AS build

RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
RUN corepack enable

RUN curl -fsSL https://bun.sh/install | bash
ENV BUN_INSTALL=/root/.bun
ENV PATH="${BUN_INSTALL}/bin:${PATH}"

WORKDIR /app

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/shared/package.json packages/shared/package.json
COPY packages/web/package.json packages/web/package.json
COPY packages/server/package.json packages/server/package.json

RUN pnpm install --frozen-lockfile

COPY . .

ARG VITE_SERVER_URL=
ARG VITE_SLACK_CLIENT_ID=
ARG VITE_SLACK_REDIRECT_URI=
ARG VITE_SLACK_TEAM_ID=
ENV VITE_SERVER_URL=${VITE_SERVER_URL}
ENV VITE_SLACK_CLIENT_ID=${VITE_SLACK_CLIENT_ID}
ENV VITE_SLACK_REDIRECT_URI=${VITE_SLACK_REDIRECT_URI}
ENV VITE_SLACK_TEAM_ID=${VITE_SLACK_TEAM_ID}

RUN pnpm --filter @music-player/web build
RUN pnpm --filter @music-player/server build

# Remove files not needed at runtime
RUN rm -rf .git .github .claude docs load-test

FROM node:20-bookworm AS runtime

RUN apt-get update && apt-get install -y --no-install-recommends \
    nginx curl ca-certificates xz-utils openssl \
  && rm -rf /var/lib/apt/lists/*

RUN corepack enable

ARG TARGETARCH
ARG YTDLP_CACHE_BUST=1

# Install yt-dlp binary directly (no package manager)
RUN if [ "$TARGETARCH" = "amd64" ]; then \
      YT_DLP_URL="https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_linux"; \
    elif [ "$TARGETARCH" = "arm64" ]; then \
      YT_DLP_URL="https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_linux_aarch64"; \
    else \
      echo "Unsupported arch: $TARGETARCH"; \
      exit 1; \
    fi \
  && curl -L "$YT_DLP_URL" -o /usr/local/bin/yt-dlp \
  && chmod +x /usr/local/bin/yt-dlp

# Install ffmpeg/ffprobe binaries directly (no package manager)
RUN if [ "$TARGETARCH" = "amd64" ]; then \
      FFMPEG_URL="https://github.com/yt-dlp/FFmpeg-Builds/releases/latest/download/ffmpeg-master-latest-linux64-gpl.tar.xz"; \
    elif [ "$TARGETARCH" = "arm64" ]; then \
      FFMPEG_URL="https://github.com/yt-dlp/FFmpeg-Builds/releases/latest/download/ffmpeg-master-latest-linuxarm64-gpl.tar.xz"; \
    else \
      echo "Unsupported arch: $TARGETARCH"; \
      exit 1; \
    fi \
  && curl -L "$FFMPEG_URL" -o /tmp/ffmpeg.tar.xz \
  && mkdir -p /tmp/ffmpeg-extract \
  && tar -xJf /tmp/ffmpeg.tar.xz -C /tmp/ffmpeg-extract --strip-components=1 \
  && install -m 0755 /tmp/ffmpeg-extract/bin/ffmpeg /usr/local/bin/ffmpeg \
  && install -m 0755 /tmp/ffmpeg-extract/bin/ffprobe /usr/local/bin/ffprobe \
  && rm -rf /tmp/ffmpeg.tar.xz /tmp/ffmpeg-extract

RUN curl -fsSL https://bun.sh/install | bash
ENV BUN_INSTALL=/root/.bun
ENV PATH="${BUN_INSTALL}/bin:${PATH}"

WORKDIR /app

COPY --from=build /app /app
COPY docker/nginx.conf /etc/nginx/nginx.conf
COPY docker/entrypoint.sh /entrypoint.sh

RUN chmod +x /entrypoint.sh

EXPOSE 3000

CMD ["/entrypoint.sh"]
