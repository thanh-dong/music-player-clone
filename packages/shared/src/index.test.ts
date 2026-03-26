import { describe, expect, it } from "vitest";
import * as shared from "./index.js";

describe("shared package exports", () => {
  it("exports constants", () => {
    expect(shared.DAILY_SONG_LIMIT).toBeDefined();
    expect(shared.SESSION_DURATION_MS).toBeDefined();
    expect(shared.FLAG_THRESHOLD).toBeDefined();
    expect(shared.DEFAULT_GENRE_LIST).toBeDefined();
    expect(shared.ACHIEVEMENT_META).toBeDefined();
  });

  it("does not export undefined values", () => {
    const exports = Object.entries(shared);
    for (const [key, value] of exports) {
      expect(value, `export "${key}" should not be undefined`).toBeDefined();
    }
  });
});
