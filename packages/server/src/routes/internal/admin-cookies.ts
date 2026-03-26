import type { CookieStatusResponse } from "@music-player/shared";
import { COOKIES_MAX_FILE_SIZE_BYTES } from "@music-player/shared";
import { Hono } from "hono";
import { z } from "zod";
import { deleteCookies, getCookieStatus, uploadCookies } from "../../lib/cookie-manager.js";
import type { AdminEnv } from "../../lib/middleware.js";
import { validateBody } from "../../lib/validate.js";

const app = new Hono<AdminEnv>();

// POST /admin/cookies/status — get current cookie status
app.post("/status", (c): Response => {
  const data: CookieStatusResponse = getCookieStatus();
  return c.json({ success: true, data });
});

// POST /admin/cookies/upload — upload and validate a cookies.txt file
const uploadSchema = z.object({
  content_base64: z
    .string()
    .min(1, "Cookie content is required")
    .max(COOKIES_MAX_FILE_SIZE_BYTES * 2, "File too large"),
});

app.post("/upload", async (c): Promise<Response> => {
  const body = c.get("body");
  const [data, error] = validateBody(uploadSchema, body, c);
  if (error) return error;

  const result = await uploadCookies(data.content_base64);
  if (!result.success) {
    return c.json({ success: false, error: result.error }, 400);
  }

  return c.json({ success: true, data: getCookieStatus() });
});

// POST /admin/cookies/delete — remove cookies file
app.post("/delete", async (c): Promise<Response> => {
  await deleteCookies();
  return c.json({ success: true });
});

export { app as adminCookiesRoutes };
