import { createHmac, timingSafeEqual } from "node:crypto";
import { SLACK_SIGNATURE_MAX_AGE_SECONDS } from "@music-player/shared";

export function verifySlackSignature(
  signingSecret: string,
  signature: string | null,
  timestamp: string | null,
  body: string,
): boolean {
  if (!signature || !timestamp) return false;

  const age = Math.abs(Date.now() / 1000 - Number(timestamp));
  if (age > SLACK_SIGNATURE_MAX_AGE_SECONDS) return false;

  const sigBase = `v0:${timestamp}:${body}`;
  const expected = `v0=${createHmac("sha256", signingSecret).update(sigBase).digest("hex")}`;

  if (signature.length !== expected.length) return false;

  return timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
}
