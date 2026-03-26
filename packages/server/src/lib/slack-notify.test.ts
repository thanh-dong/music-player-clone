import { describe, expect, it } from "bun:test";
import { getAppState, setAppState } from "./slack-notify.js";

describe("app_state helpers", () => {
  it("returns null for unknown key", () => {
    expect(getAppState("nonexistent_key_xyz")).toBeNull();
  });

  it("stores and retrieves a value", () => {
    setAppState("test_key", "hello");
    expect(getAppState("test_key")).toBe("hello");
  });

  it("overwrites an existing value", () => {
    setAppState("test_key2", "first");
    setAppState("test_key2", "second");
    expect(getAppState("test_key2")).toBe("second");
  });
});
