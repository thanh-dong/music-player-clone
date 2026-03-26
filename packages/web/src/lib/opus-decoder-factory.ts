import type { OggOpusDecoder } from "ogg-opus-decoder";

interface DecoderFactoryState {
  cachedDecoder: OggOpusDecoder | null;
  loaderPromise: Promise<OggOpusDecoder | null> | null;
  disposed: boolean;
}

const factoryStateByOwner = new WeakMap<object, DecoderFactoryState>();

function getFactoryState(owner: object): DecoderFactoryState {
  const existing = factoryStateByOwner.get(owner);
  if (existing) {
    return existing;
  }

  const created: DecoderFactoryState = {
    cachedDecoder: null,
    loaderPromise: null,
    disposed: false,
  };
  factoryStateByOwner.set(owner, created);
  return created;
}

/**
 * Lazily creates and caches an OggOpusDecoder instance.
 * Returns `null` if the factory has been disposed.
 */
export async function getOrCreateDecoder(owner: object): Promise<OggOpusDecoder | null> {
  const state = getFactoryState(owner);

  if (state.disposed) {
    return null;
  }

  if (state.cachedDecoder) {
    return state.cachedDecoder;
  }

  if (!state.loaderPromise) {
    state.loaderPromise = (async () => {
      const { OggOpusDecoder } = await import("ogg-opus-decoder");
      const decoder = new OggOpusDecoder();
      await decoder.ready;

      if (state.disposed) {
        decoder.free();
        return null;
      }

      state.cachedDecoder = decoder;
      return decoder;
    })().finally(() => {
      state.loaderPromise = null;
    });
  }

  return state.loaderPromise;
}

/**
 * Resets the cached decoder so it can decode a fresh Ogg stream.
 * Returns a promise that resolves when the reset completes.
 */
export async function resetDecoder(owner: object): Promise<void> {
  const state = getFactoryState(owner);
  if (!state.cachedDecoder) return;
  await state.cachedDecoder.reset();
}

/**
 * Frees the cached decoder and marks the factory as disposed.
 * After calling this, getOrCreateDecoder() returns null.
 */
export function disposeDecoder(owner: object): void {
  const state = getFactoryState(owner);
  state.disposed = true;
  state.cachedDecoder?.free();
  state.cachedDecoder = null;
}

/**
 * Reactivates the factory after a dispose, allowing new decoders to be created.
 */
export function reactivateFactory(owner: object): void {
  const state = getFactoryState(owner);
  state.disposed = false;
}
