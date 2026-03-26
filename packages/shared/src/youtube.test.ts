import { describe, expect, it } from "vitest";
import { extractYoutubeId, normalizeYoutubeUrl } from "./youtube.js";

describe("extractYoutubeId", () => {
  it("extracts ID from standard URL", () => {
    expect(extractYoutubeId("https://www.youtube.com/watch?v=89WM3df3Xvw")).toBe("89WM3df3Xvw");
  });

  it("extracts ID from URL with extra query params", () => {
    expect(
      extractYoutubeId(
        "https://www.youtube.com/watch?v=89WM3df3Xvw&list=RD89WM3df3Xvw&start_radio=1",
      ),
    ).toBe("89WM3df3Xvw");
  });

  it("extracts ID from short URL", () => {
    expect(extractYoutubeId("https://youtu.be/89WM3df3Xvw")).toBe("89WM3df3Xvw");
  });

  it("extracts ID from short URL with si param", () => {
    expect(extractYoutubeId("https://youtu.be/89WM3df3Xvw?si=abc123")).toBe("89WM3df3Xvw");
  });

  it("extracts ID from embed URL", () => {
    expect(extractYoutubeId("https://www.youtube.com/embed/89WM3df3Xvw")).toBe("89WM3df3Xvw");
  });

  it("extracts ID from mobile URL", () => {
    expect(extractYoutubeId("https://m.youtube.com/watch?v=89WM3df3Xvw")).toBe("89WM3df3Xvw");
  });

  it("returns null for non-YouTube URL", () => {
    expect(extractYoutubeId("https://vimeo.com/123456")).toBeNull();
  });

  it("returns null for empty string", () => {
    expect(extractYoutubeId("")).toBeNull();
  });

  it("returns null for plain text", () => {
    expect(extractYoutubeId("some random search query")).toBeNull();
  });
});

describe("normalizeYoutubeUrl", () => {
  it("strips extra query params from standard URL", () => {
    expect(
      normalizeYoutubeUrl(
        "https://www.youtube.com/watch?v=89WM3df3Xvw&list=RD89WM3df3Xvw&start_radio=1",
      ),
    ).toBe("https://www.youtube.com/watch?v=89WM3df3Xvw");
  });

  it("normalizes short URL to standard format", () => {
    expect(normalizeYoutubeUrl("https://youtu.be/89WM3df3Xvw?si=abc123")).toBe(
      "https://www.youtube.com/watch?v=89WM3df3Xvw",
    );
  });

  it("normalizes embed URL to standard format", () => {
    expect(normalizeYoutubeUrl("https://www.youtube.com/embed/89WM3df3Xvw")).toBe(
      "https://www.youtube.com/watch?v=89WM3df3Xvw",
    );
  });

  it("strips timestamp param", () => {
    expect(normalizeYoutubeUrl("https://www.youtube.com/watch?v=89WM3df3Xvw&t=120")).toBe(
      "https://www.youtube.com/watch?v=89WM3df3Xvw",
    );
  });

  it("returns clean URL unchanged", () => {
    expect(normalizeYoutubeUrl("https://www.youtube.com/watch?v=89WM3df3Xvw")).toBe(
      "https://www.youtube.com/watch?v=89WM3df3Xvw",
    );
  });

  it("returns null for invalid input", () => {
    expect(normalizeYoutubeUrl("not a url")).toBeNull();
  });

  it("returns null for non-YouTube URL", () => {
    expect(normalizeYoutubeUrl("https://vimeo.com/123456")).toBeNull();
  });
});
