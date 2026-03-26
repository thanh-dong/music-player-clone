import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  disposeDecoder,
  getOrCreateDecoder,
  reactivateFactory,
  resetDecoder,
} from "./opus-decoder-factory.js";

class MockOggOpusDecoder {
  public readonly ready = Promise.resolve();
  public free = vi.fn();
  public reset = vi.fn(async () => {});
  public decode = vi.fn();
}

vi.mock("ogg-opus-decoder", () => ({
  OggOpusDecoder: MockOggOpusDecoder,
}));

describe("opus-decoder-factory", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("keeps decoder instances isolated per owner", async () => {
    const ownerA = {};
    const ownerB = {};

    reactivateFactory(ownerA);
    reactivateFactory(ownerB);

    const decoderA = await getOrCreateDecoder(ownerA);
    const decoderB = await getOrCreateDecoder(ownerB);

    expect(decoderA).not.toBeNull();
    expect(decoderB).not.toBeNull();
    expect(decoderA).not.toBe(decoderB);
  });

  it("disposing one owner does not affect other owners", async () => {
    const ownerA = {};
    const ownerB = {};

    reactivateFactory(ownerA);
    reactivateFactory(ownerB);

    const decoderA = await getOrCreateDecoder(ownerA);
    const decoderB = await getOrCreateDecoder(ownerB);

    disposeDecoder(ownerA);

    const decoderBAfterDispose = await getOrCreateDecoder(ownerB);

    expect(decoderA).not.toBeNull();
    expect(decoderB).not.toBeNull();
    expect(decoderBAfterDispose).toBe(decoderB);
  });

  it("requires reactivation after dispose for the same owner", async () => {
    const owner = {};

    reactivateFactory(owner);
    const firstDecoder = await getOrCreateDecoder(owner);

    disposeDecoder(owner);
    const blockedDecoder = await getOrCreateDecoder(owner);

    reactivateFactory(owner);
    const secondDecoder = await getOrCreateDecoder(owner);

    await resetDecoder(owner);

    expect(firstDecoder).not.toBeNull();
    expect(blockedDecoder).toBeNull();
    expect(secondDecoder).not.toBeNull();
    expect(secondDecoder).not.toBe(firstDecoder);
    expect((secondDecoder as unknown as MockOggOpusDecoder).reset).toHaveBeenCalledTimes(1);
  });
});
