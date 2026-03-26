import { describe, expect, it } from "bun:test";
import { createHmac } from "node:crypto";
import { verifySlackSignature } from "./slack-verify.js";

const SECRET = "test-signing-secret";

function makeSignature(timestamp: string, body: string): string {
  const sigBase = `v0:${timestamp}:${body}`;
  return `v0=${createHmac("sha256", SECRET).update(sigBase).digest("hex")}`;
}

describe("verifySlackSignature", () => {
  it("returns true for a valid signature", () => {
    const timestamp = String(Math.floor(Date.now() / 1000));
    const body = "command=/add&text=https://youtube.com/watch?v=abc";
    const signature = makeSignature(timestamp, body);

    expect(verifySlackSignature(SECRET, signature, timestamp, body)).toBe(true);
  });

  it("returns false for an invalid signature", () => {
    const timestamp = String(Math.floor(Date.now() / 1000));
    const body = "command=/add&text=https://youtube.com/watch?v=abc";

    expect(verifySlackSignature(SECRET, "v0=invalidsig", timestamp, body)).toBe(false);
  });

  it("returns false for a stale timestamp (> 5 minutes old)", () => {
    const staleTimestamp = String(Math.floor(Date.now() / 1000) - 400);
    const body = "command=/add&text=https://youtube.com/watch?v=abc";
    const signature = makeSignature(staleTimestamp, body);

    expect(verifySlackSignature(SECRET, signature, staleTimestamp, body)).toBe(false);
  });

  it("returns false for missing signature", () => {
    const timestamp = String(Math.floor(Date.now() / 1000));
    expect(verifySlackSignature(SECRET, null, timestamp, "body")).toBe(false);
  });

  it("returns false for missing timestamp", () => {
    expect(verifySlackSignature(SECRET, "v0=abc", null, "body")).toBe(false);
  });
});
