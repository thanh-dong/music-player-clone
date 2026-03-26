import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readStoredLastNonZeroVolume, readStoredVolume, sliderToGain } from "./volume.js";

// Simple localStorage stub
let store: Record<string, string> = {};
const stubLocalStorage = {
  getItem: (key: string) => store[key] ?? null,
  setItem: (key: string, value: string) => {
    store[key] = value;
  },
  removeItem: (key: string) => {
    delete store[key];
  },
  clear: () => {
    store = {};
  },
};

beforeEach(() => {
  store = {};
  Object.defineProperty(globalThis, "localStorage", {
    value: stubLocalStorage,
    writable: true,
    configurable: true,
  });
});

afterEach(() => {
  store = {};
});

describe("sliderToGain", () => {
  it("maps 0 to 0 (silence)", () => {
    expect(sliderToGain(0)).toBe(0);
  });

  it("maps 1 to 1 (full volume)", () => {
    expect(sliderToGain(1)).toBe(1);
  });

  it("applies a sub-linear curve so mid-slider feels perceptually even", () => {
    // Quadratic curve: sliderToGain(0.5) = 0.25, which sounds like ~50% volume to human ears
    expect(sliderToGain(0.5)).toBeCloseTo(0.25, 5);
  });

  it("is strictly less than input for values between 0 and 1", () => {
    expect(sliderToGain(0.7)).toBeLessThan(0.7);
  });

  it("clamps values below 0 to 0", () => {
    expect(sliderToGain(-0.5)).toBe(0);
  });

  it("clamps values above 1 to 1", () => {
    expect(sliderToGain(1.5)).toBe(1);
  });
});

describe("readStoredVolume", () => {
  it("returns null when no volume stored", () => {
    expect(readStoredVolume()).toBeNull();
  });

  it("returns stored volume as a number", () => {
    localStorage.setItem("silentiumfm:volume", "0.6");
    expect(readStoredVolume()).toBeCloseTo(0.6);
  });

  it("returns 0 for stored value of 0 (muted)", () => {
    localStorage.setItem("silentiumfm:volume", "0");
    expect(readStoredVolume()).toBe(0);
  });

  it("clamps stored volume above 1 to 1", () => {
    localStorage.setItem("silentiumfm:volume", "2.0");
    expect(readStoredVolume()).toBe(1);
  });

  it("returns null for non-finite value", () => {
    localStorage.setItem("silentiumfm:volume", "not-a-number");
    expect(readStoredVolume()).toBeNull();
  });
});

describe("readStoredLastNonZeroVolume", () => {
  it("returns null when no value stored", () => {
    expect(readStoredLastNonZeroVolume()).toBeNull();
  });

  it("returns stored last-nonzero volume", () => {
    localStorage.setItem("silentiumfm:volume:nonzero", "0.7");
    expect(readStoredLastNonZeroVolume()).toBeCloseTo(0.7);
  });

  it("returns null for non-finite value", () => {
    localStorage.setItem("silentiumfm:volume:nonzero", "not-a-number");
    expect(readStoredLastNonZeroVolume()).toBeNull();
  });

  it("clamps stored value to [0, 1]", () => {
    localStorage.setItem("silentiumfm:volume:nonzero", "-0.1");
    expect(readStoredLastNonZeroVolume()).toBe(0);

    localStorage.setItem("silentiumfm:volume:nonzero", "1.5");
    expect(readStoredLastNonZeroVolume()).toBe(1);
  });
});
