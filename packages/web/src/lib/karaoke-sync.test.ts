import { describe, expect, test } from "vitest";
import { computeExpectedPosition } from "./karaoke-sync.js";

describe("computeExpectedPosition", () => {
  test("returns elapsed seconds since startedAt", () => {
    const position = computeExpectedPosition(90_000, 100_000);
    expect(position).toBe(10);
  });

  test("clamps to zero if startedAt is in the future", () => {
    const position = computeExpectedPosition(110_000, 100_000);
    expect(position).toBe(0);
  });
});
