function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} environment variable is required`);
  return value;
}

export const PORT = parseInt(process.env.PORT ?? "3001", 10);
export const INTERNAL_API_SECRET = requireEnv("INTERNAL_API_SECRET");
export const DATABASE_PATH = process.env.DATABASE_PATH ?? "../../data/music-player.db";

export const SLACK_CLIENT_ID = requireEnv("SLACK_CLIENT_ID");
export const SLACK_CLIENT_SECRET = requireEnv("SLACK_CLIENT_SECRET");
export const SLACK_REDIRECT_URI = requireEnv("SLACK_REDIRECT_URI");
export const SESSION_SECRET = process.env.SESSION_SECRET ?? "";
const rawWebAppUrl = process.env.WEB_APP_URL ?? "https://localhost:3000";

/**
 * Allowed CORS origins. Browsers may access the app via `localhost` or
 * `127.0.0.1`, so we allow both variants.
 */
export const WEB_APP_ORIGINS: string[] = (() => {
  const origins = new Set<string>([rawWebAppUrl]);
  try {
    const parsed = new URL(rawWebAppUrl);
    if (parsed.hostname === "localhost") {
      parsed.hostname = "127.0.0.1";
      origins.add(parsed.origin);
    } else if (parsed.hostname === "127.0.0.1") {
      parsed.hostname = "localhost";
      origins.add(parsed.origin);
    }
  } catch {
    // keep rawWebAppUrl only
  }
  return [...origins];
})();

/** @deprecated Use WEB_APP_ORIGINS for CORS. Kept for non-CORS uses. */
export const WEB_APP_URL = rawWebAppUrl;
export const ADMIN_SLACK_ID = process.env.ADMIN_SLACK_ID ?? "";
export const YOUTUBE_API_KEY = process.env.YOUTUBE_API_KEY ?? "";

export const YOUTUBE_API_KEYS: string[] = (() => {
  const multi = process.env.YOUTUBE_API_KEYS;
  if (multi) {
    return multi
      .split(",")
      .map((k) => k.trim())
      .filter(Boolean);
  }
  const single = process.env.YOUTUBE_API_KEY ?? "";
  return single ? [single] : [];
})();
/**
 * Bun.serve() idleTimeout applies to ALL connections (HTTP + WebSocket).
 * Audio streaming uses one-way HTTP (server→client only), so Bun sees
 * no client data and kills the socket. Set to 0 to disable — audio
 * streams can last hours. Dead connections are still cleaned up by:
 *  - controller.enqueue() throwing on write to dead peer
 *  - resetStreamState() on song transitions
 *  - Socket.IO's own pingInterval/pingTimeout heartbeat
 */
export const SERVER_IDLE_TIMEOUT_SECONDS = 0;

export const SLACK_SIGNING_SECRET = process.env.SLACK_SIGNING_SECRET ?? "";
export const SLACK_BOT_TOKEN = process.env.SLACK_BOT_TOKEN ?? "";
export const SLACK_MUSIC_CHANNEL_ID = process.env.SLACK_MUSIC_CHANNEL_ID ?? "";

// Raw env value; 0 means "not set — fall back to DB or constant default"
export const FLAG_THRESHOLD_ENV: number = (() => {
  const raw = process.env.FLAG_THRESHOLD;
  if (!raw) return 0;
  const n = Number.parseInt(raw, 10);
  return Number.isNaN(n) || n < 1 ? 0 : n;
})();
