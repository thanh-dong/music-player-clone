import { describe, expect, it } from "bun:test";
import { getCookieExpiresAt, sanitizeCookieContent } from "./cookie-manager.js";

describe("sanitizeCookieContent", () => {
  const validLine = ".youtube.com\tTRUE\t/\tTRUE\t1700000000\tSID\tabc123";

  it("accepts valid Netscape cookie lines", () => {
    const result = sanitizeCookieContent(validLine);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.content).toContain("# Netscape HTTP Cookie File");
      expect(result.content).toContain(validLine);
    }
  });

  it("prepends Netscape header even if input lacks one", () => {
    const result = sanitizeCookieContent(validLine);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.content.startsWith("# Netscape HTTP Cookie File")).toBe(true);
    }
  });

  it("preserves existing Netscape header comment", () => {
    const input = `# Netscape HTTP Cookie File\n${validLine}`;
    const result = sanitizeCookieContent(input);
    expect(result.success).toBe(true);
    if (result.success) {
      // Should not have double headers
      const headerCount = result.content.split("# Netscape HTTP Cookie File").length - 1;
      expect(headerCount).toBe(1);
    }
  });

  it("strips BOM from input", () => {
    const input = `\uFEFF${validLine}`;
    const result = sanitizeCookieContent(input);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.content).not.toContain("\uFEFF");
    }
  });

  it("skips lines with wrong number of fields", () => {
    const input = `${validLine}\nbad\tline\tonly`;
    const result = sanitizeCookieContent(input);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.content).toContain(validLine);
      expect(result.content).not.toContain("bad");
    }
  });

  it("rejects shell metacharacters", () => {
    const malicious = ".youtube.com\tTRUE\t/\tTRUE\t1700000000\tSID\tval;rm -rf /";
    const result = sanitizeCookieContent(malicious);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error).toContain("disallowed characters");
    }
  });

  it("rejects pipe metacharacter", () => {
    const malicious = ".youtube.com\tTRUE\t/\tTRUE\t1700000000\tSID\tval|exploit";
    const result = sanitizeCookieContent(malicious);
    expect(result.success).toBe(false);
  });

  it("rejects backtick metacharacter", () => {
    const malicious = ".youtube.com\tTRUE\t/\tTRUE\t1700000000\tSID\t`whoami`";
    const result = sanitizeCookieContent(malicious);
    expect(result.success).toBe(false);
  });

  it("rejects dollar sign metacharacter", () => {
    const malicious = ".youtube.com\tTRUE\t/\tTRUE\t1700000000\tSID\t$(cmd)";
    const result = sanitizeCookieContent(malicious);
    expect(result.success).toBe(false);
  });

  it("skips domain with path traversal", () => {
    const traversal = "..youtube.com\tTRUE\t/\tTRUE\t1700000000\tSID\tabc";
    const input = `${validLine}\n${traversal}`;
    const result = sanitizeCookieContent(input);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.content).not.toContain("..youtube");
    }
  });

  it("returns error when no valid cookie lines found", () => {
    const result = sanitizeCookieContent("# just a comment\n\n");
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error).toContain("No valid cookie entries");
    }
  });

  it("skips lines with invalid flag field", () => {
    const bad = ".youtube.com\tMAYBE\t/\tTRUE\t1700000000\tSID\tabc";
    const input = `${validLine}\n${bad}`;
    const result = sanitizeCookieContent(input);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.content).not.toContain("MAYBE");
    }
  });

  it("skips lines with non-numeric expiration", () => {
    const bad = ".youtube.com\tTRUE\t/\tTRUE\tnever\tSID\tabc";
    const input = `${validLine}\n${bad}`;
    const result = sanitizeCookieContent(input);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.content).not.toContain("never");
    }
  });

  it("skips lines with empty cookie name", () => {
    const bad = ".youtube.com\tTRUE\t/\tTRUE\t1700000000\t\tabc";
    const input = `${validLine}\n${bad}`;
    const result = sanitizeCookieContent(input);
    expect(result.success).toBe(true);
  });

  it("allows ampersand in cookie values (common in YouTube cookies)", () => {
    const line =
      ".youtube.com\tTRUE\t/\tTRUE\t1700000000\tPREF\tf6=40000080&tz=Asia.Saigon&f4=4000000";
    const result = sanitizeCookieContent(line);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.content).toContain("f6=40000080&tz=Asia.Saigon");
    }
  });

  it("handles multiple valid lines", () => {
    const line2 = ".google.com\tFALSE\t/\tFALSE\t1800000000\tNID\txyz789";
    const input = `${validLine}\n${line2}`;
    const result = sanitizeCookieContent(input);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.content).toContain(validLine);
      expect(result.content).toContain(line2);
    }
  });
});

describe("getCookieExpiresAt", () => {
  it("returns the latest cookie expiration as an ISO string", () => {
    const content = [
      "# Netscape HTTP Cookie File",
      ".youtube.com\tTRUE\t/\tTRUE\t1735689600\tSID\tabc123",
      ".google.com\tFALSE\t/\tFALSE\t1735776000\tHSID\txyz789",
    ].join("\n");

    expect(getCookieExpiresAt(content)).toBe("2025-01-02T00:00:00.000Z");
  });

  it("returns null when the file has no valid persistent expiration", () => {
    const content = [
      "# Netscape HTTP Cookie File",
      ".youtube.com\tTRUE\t/\tTRUE\t0\tSID\tabc123",
      ".youtube.com\tTRUE\t/\tTRUE\tnot-a-number\tSSID\tdef456",
    ].join("\n");

    expect(getCookieExpiresAt(content)).toBeNull();
  });
});
