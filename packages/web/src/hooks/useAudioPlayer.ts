import {
  AUDIO_CLIENT_START_BUFFER_MS,
  AUDIO_MAX_BUFFER_MS,
  AUDIO_SCHEDULED_AHEAD_MS,
  AUDIO_START_SCHEDULE_LEAD_MS,
  AUDIO_STREAM_CHANNELS,
  AUDIO_STREAM_SAMPLE_RATE,
  DEFAULT_VOLUME,
} from "@music-player/shared";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  disposeDecoder,
  getOrCreateDecoder,
  reactivateFactory,
  resetDecoder,
} from "../lib/opus-decoder-factory.js";
import { sliderToGain } from "../lib/volume.js";

const STARTUP_FADE_IN_SECONDS = 0.2;
const NODE_SWAP_FADE_OUT_SECONDS = 0.02;
// Detect imminent buffer runout this many seconds ahead and start a proactive
// fade-out while audio is still playing, so the ending tapers rather than cuts.
// Must be > NODE_SWAP_FADE_OUT_SECONDS (20ms) + scheduler interval (25ms) + margin,
// so the gain-fade completes before the last scheduled source ends.
// 30ms was too tight: with 25ms scheduler jitter the fade could fire with only
// ~5ms of audio left — not enough for the 20ms ramp → waveform cuts at non-zero gain → pop.
const PROACTIVE_FADE_THRESHOLD_S = 0.1;
// After any gap (reactive or proactive), hold back scheduling until this many
// ms of decoded audio are queued — prevents immediate re-gap and micro-stutter.
const REBUFFER_AFTER_GAP_MS = 50;

interface ReplaceGainNodeOptions {
  /** Duration in seconds to fade the new gain in. 0 = stay silent (default). */
  fadeInDuration?: number;
}

interface AudioPlayerState {
  isPlaying: boolean;
  isBuffering: boolean;
}

interface UseAudioPlayerReturn {
  /** Feed an Ogg Opus chunk to the decoder and scheduler */
  playChunk: (data: Uint8Array) => void;
  /** Stop playback and clear all buffers */
  stop: () => void;
  /** Reset decoder/buffers while keeping HTTP stream alive */
  resetForNewSong: () => void;
  /** Set volume (0.0 - 1.0) */
  setVolume: (volume: number) => void;
  /** Update server sync anchor (logical song start timestamp) */
  setSyncAnchor: (startedAtMs: number | null) => void;
  /** Create and resume AudioContext — call from a user gesture handler */
  activate: () => void;
  /** Current player state */
  state: AudioPlayerState;
}

interface DecodedBuffer {
  audioBuffer: AudioBuffer;
  duration: number;
}

export type AudioOutputMode = "direct" | "bridge";

interface UseAudioPlayerOptions {
  outputMode?: AudioOutputMode;
}

export function useAudioPlayer(options?: UseAudioPlayerOptions): UseAudioPlayerReturn {
  const [state, setState] = useState<AudioPlayerState>({
    isPlaying: false,
    isBuffering: false,
  });

  const audioContextRef = useRef<AudioContext | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);
  const bgAudioElRef = useRef<HTMLAudioElement | null>(null);
  const mediaStreamDestRef = useRef<MediaStreamAudioDestinationNode | null>(null);
  const usingMediaStreamRef = useRef(false);
  const bufferQueueRef = useRef<DecodedBuffer[]>([]);
  const nextPlayTimeRef = useRef(0);
  const totalBufferedMsRef = useRef(0);
  const playbackStartedRef = useRef(false);
  const hasStartedOnceRef = useRef(false);
  const isStoppedRef = useRef(false);
  const decoderResetPromiseRef = useRef<Promise<void>>(Promise.resolve());
  const decodeQueueRef = useRef<Promise<void>>(Promise.resolve());
  // Initialize with the gain value (not raw slider default) so AudioContext activation
  // before the first volume-sync effect uses the correct perceptual gain.
  const desiredVolumeRef = useRef(sliderToGain(DEFAULT_VOLUME));
  const streamGenerationRef = useRef(0);
  const decoderOwnerRef = useRef({});
  // True when the gain node was just replaced during gap recovery and no sources
  // have been scheduled yet. The fade-in is deferred to the actual source start
  // time (nextPlayTimeRef) rather than applied immediately — this ensures audio
  // fades in from 0 even if data arrives seconds after the gap was detected.
  const gainNeedsFadeInRef = useRef(false);
  // Set alongside gainNeedsFadeInRef whenever a gap is detected (reactive or
  // proactive). While true, the scheduling while loop waits for REBUFFER_AFTER_GAP_MS
  // of decoded audio before restarting, preventing immediate re-gap micro-stutter.
  const needsRebufferRef = useRef(false);
  const syncStartedAtMsRef = useRef<number | null>(null);
  // Tracks chunks currently in the async decode queue (promise chain) but not yet
  // pushed to bufferQueueRef. Used to suppress false-positive proactive fades: when
  // the buffer queue appears empty but data is actively being decoded, the proactive
  // fade would fire unnecessarily — causing audible silence gaps even though audio
  // is about to resume. Reset to 0 on resetForNewSong/stop so old-gen decode chain
  // links (which check generation and skip the decrement) don't corrupt the counter.
  const pendingDecodeCountRef = useRef(0);
  const outputModeRef = useRef<AudioOutputMode>(options?.outputMode ?? "direct");

  outputModeRef.current = options?.outputMode ?? "direct";

  useEffect(() => {
    reactivateFactory(decoderOwnerRef.current);
    return () => {
      disposeDecoder(decoderOwnerRef.current);
      audioContextRef.current?.close();
      audioContextRef.current = null;
      if (bgAudioElRef.current) {
        bgAudioElRef.current.pause();
        bgAudioElRef.current.srcObject = null;
        bgAudioElRef.current.remove();
        bgAudioElRef.current = null;
      }
      mediaStreamDestRef.current = null;
    };
  }, []);

  const connectGainToOutput = useCallback((gain: GainNode, ctx: AudioContext): void => {
    if (usingMediaStreamRef.current && mediaStreamDestRef.current) {
      gain.connect(mediaStreamDestRef.current);
    } else {
      gain.connect(ctx.destination);
    }
  }, []);

  /**
   * Silence the current gain node and replace it with a fresh one.
   */
  const replaceGainNode = useCallback(
    (options?: ReplaceGainNodeOptions): void => {
      const fadeInDuration = options?.fadeInDuration ?? 0;
      const ctx = audioContextRef.current;
      const oldGain = gainNodeRef.current;
      if (!ctx || !oldGain) return;

      const now = ctx.currentTime;

      // Hold current value, then fade out before disconnecting.
      // This avoids waveform discontinuities when tearing down/replacing nodes.
      oldGain.gain.cancelScheduledValues(now);
      if (typeof oldGain.gain.cancelAndHoldAtTime === "function") {
        oldGain.gain.cancelAndHoldAtTime(now);
      } else {
        oldGain.gain.setValueAtTime(oldGain.gain.value, now);
      }
      oldGain.gain.linearRampToValueAtTime(0, now + NODE_SWAP_FADE_OUT_SECONDS);
      setTimeout(() => oldGain.disconnect(), (NODE_SWAP_FADE_OUT_SECONDS + 0.02) * 1000);

      // New gain starts at 0; optionally apply an immediate fade-in.
      const newGain = ctx.createGain();
      newGain.gain.setValueAtTime(0, now);
      if (fadeInDuration > 0) {
        newGain.gain.linearRampToValueAtTime(desiredVolumeRef.current, now + fadeInDuration);
      }
      connectGainToOutput(newGain, ctx);
      gainNodeRef.current = newGain;
    },
    [connectGainToOutput],
  );

  const ensureAudioContext = useCallback((): {
    ctx: AudioContext;
    gain: GainNode;
  } | null => {
    if (audioContextRef.current && gainNodeRef.current) {
      // A closed AudioContext (from unmount cleanup) cannot be resumed — recreate it
      if (audioContextRef.current.state === "closed") {
        audioContextRef.current = null;
        gainNodeRef.current = null;
      } else {
        if (audioContextRef.current.state === "suspended") {
          void audioContextRef.current.resume();
        }
        return { ctx: audioContextRef.current, gain: gainNodeRef.current };
      }
    }

    try {
      // Let the browser use the device's native output sample rate.
      const ctx = new AudioContext();
      if (ctx.state === "suspended") {
        void ctx.resume();
      }

      console.info(`[audio-player] AudioContext created at ${ctx.sampleRate} Hz (device native)`);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(desiredVolumeRef.current, ctx.currentTime);

      usingMediaStreamRef.current = false;
      mediaStreamDestRef.current = null;

      if (outputModeRef.current === "bridge") {
        try {
          const streamDest = ctx.createMediaStreamDestination();
          gain.connect(streamDest);
          mediaStreamDestRef.current = streamDest;

          if (!bgAudioElRef.current) {
            const el = document.createElement("audio");
            el.setAttribute("playsinline", "");
            el.style.display = "none";
            document.body.appendChild(el);
            bgAudioElRef.current = el;
          }

          bgAudioElRef.current.playbackRate = 1.0;
          bgAudioElRef.current.srcObject = streamDest.stream;
          void bgAudioElRef.current.play().catch(() => {
            if (!usingMediaStreamRef.current) return;
            gain.connect(ctx.destination);
            usingMediaStreamRef.current = false;
          });
          usingMediaStreamRef.current = true;
        } catch {
          usingMediaStreamRef.current = false;
        }
      }

      if (!usingMediaStreamRef.current) {
        gain.connect(ctx.destination);
      }

      audioContextRef.current = ctx;
      gainNodeRef.current = gain;
      return { ctx, gain };
    } catch {
      return null;
    }
  }, []);

  /**
   * Create and resume AudioContext immediately.
   * MUST be called from a user gesture (click/touch/keydown) handler
   * so the browser allows audio playback.
   */
  const activate = useCallback(() => {
    ensureAudioContext();
    void getOrCreateDecoder(decoderOwnerRef.current);
  }, [ensureAudioContext]);

  const scheduleBuffers = useCallback(() => {
    const audio = ensureAudioContext();
    if (!audio) return;
    const { ctx } = audio;
    let { gain } = audio;

    const now = ctx.currentTime;
    if (nextPlayTimeRef.current < now) {
      const gap = now - nextPlayTimeRef.current;
      if (gap > 0.15) {
        if (nextPlayTimeRef.current === 0) {
          // Fresh start after a reset — no past-due sources exist.
          // The startup fade in playChunk already set a 200ms ramp on the
          // current gain; don't replace the gain node here. Just set the
          // schedule anchor so sources start inside the fade window.
          nextPlayTimeRef.current = now + AUDIO_START_SCHEDULE_LEAD_MS / 1000;
        } else if (!gainNeedsFadeInRef.current) {
          // Gap during active scheduling (iOS background suspend, tab throttle,
          // or buffer underrun). Sources scheduled before the gap are past-due —
          // BufferSource.start(pastTime) plays IMMEDIATELY, so multiple sources
          // fire at once → "machine gun" rapid stutter.
          // Replace the gain node to silence them.
          // Skip if proactive detection already replaced the gain node.
          replaceGainNode();
          const newGain = gainNodeRef.current;
          if (!newGain) return;
          gain = newGain;
          gainNeedsFadeInRef.current = true;
          needsRebufferRef.current = true;
          nextPlayTimeRef.current = now + AUDIO_START_SCHEDULE_LEAD_MS / 1000;
        } else {
          // Gain already replaced by proactive detection — just reset time anchor.
          nextPlayTimeRef.current = now + AUDIO_START_SCHEDULE_LEAD_MS / 1000;
        }
      } else if (!gainNeedsFadeInRef.current) {
        // Small gap (<150 ms) — past-due sources may still be playing on the
        // current gain node. Inserting setValueAtTime(0) on an active node
        // creates a hard discontinuity → pop + stutter. Replace the gain node
        // (clean 20ms fade-out) so those sources drain silently, then defer
        // the fade-in to the first new source's scheduled start time.
        // Skip if proactive detection already replaced the gain node.
        replaceGainNode();
        const newGainSmall = gainNodeRef.current;
        if (!newGainSmall) return;
        gain = newGainSmall;
        gainNeedsFadeInRef.current = true;
        needsRebufferRef.current = true;
        nextPlayTimeRef.current = now + AUDIO_START_SCHEDULE_LEAD_MS / 1000;
      } else {
        // Gain already replaced by proactive detection — just reset time anchor.
        nextPlayTimeRef.current = now + AUDIO_START_SCHEDULE_LEAD_MS / 1000;
      }
    }

    // Proactive runout detection: if scheduled audio is nearly exhausted and
    // the decode queue is empty, start a smooth fade-out NOW while audio is
    // still playing — so the ending tapers rather than cutting abruptly to silence.
    // The deferred fade-in and rebuffer gate handle clean restart on recovery.
    const timeAhead = nextPlayTimeRef.current - now;
    if (
      timeAhead >= 0 &&
      timeAhead < PROACTIVE_FADE_THRESHOLD_S &&
      bufferQueueRef.current.length === 0 &&
      pendingDecodeCountRef.current === 0 &&
      !gainNeedsFadeInRef.current &&
      playbackStartedRef.current
    ) {
      replaceGainNode();
      const newGainProactive = gainNodeRef.current;
      if (!newGainProactive) return;
      gain = newGainProactive;
      gainNeedsFadeInRef.current = true;
      needsRebufferRef.current = true;
    }

    const targetAhead = AUDIO_SCHEDULED_AHEAD_MS / 1000;
    while (bufferQueueRef.current.length > 0 && nextPlayTimeRef.current - now < targetAhead) {
      // After any gap (reactive or proactive), hold back scheduling until enough
      // decoded audio is queued to avoid immediately re-gapping (micro-stutter).
      if (needsRebufferRef.current && totalBufferedMsRef.current < REBUFFER_AFTER_GAP_MS) {
        break;
      }
      needsRebufferRef.current = false;

      const item = bufferQueueRef.current.shift();
      if (!item) break;

      totalBufferedMsRef.current = Math.max(0, totalBufferedMsRef.current - item.duration * 1000);

      const source = ctx.createBufferSource();
      source.buffer = item.audioBuffer;
      source.connect(gain);

      // Deferred fade-in: applied at the actual source start time so audio
      // fades in from 0 regardless of how long after gap detection data arrived.
      // Without this, a 20ms fade completing at t+20ms but audio not starting
      // until t+90ms means the first mid-song sample hits at full gain → pop.
      if (gainNeedsFadeInRef.current) {
        gainNeedsFadeInRef.current = false;
        // Anchor to 0 at the source start time so the ramp starts cleanly
        // even if no automation was set at this exact timestamp.
        gain.gain.setValueAtTime(0, nextPlayTimeRef.current);
        gain.gain.linearRampToValueAtTime(
          desiredVolumeRef.current,
          nextPlayTimeRef.current + STARTUP_FADE_IN_SECONDS,
        );
      }

      // iOS Safari may not fire onended reliably during background
      // AudioContext suspend/resume cycles (WebKit #221334, #227199).
      // Undisconnected ghost nodes accumulate in the audio graph,
      // increasing rendering thread load until it produces noise.
      // Backup timer ensures disconnect even if onended never fires.
      const backupTimer = setTimeout(
        () => {
          try {
            source.disconnect();
          } catch {
            /* already disconnected */
          }
        },
        (item.duration + 2) * 1000,
      );
      source.onended = () => {
        clearTimeout(backupTimer);
        try {
          source.disconnect();
        } catch {
          /* already disconnected */
        }
      };

      source.start(nextPlayTimeRef.current);
      nextPlayTimeRef.current += item.duration;
    }
  }, [ensureAudioContext, replaceGainNode]);

  // Keep scheduling from the buffer queue even between chunk arrivals.
  // Without this, a network jitter gap means no chunks decoded → scheduleBuffers
  // never called → scheduled audio runs out → audible gap.
  useEffect(() => {
    if (!state.isPlaying) return;
    const id = setInterval(scheduleBuffers, 25);
    return () => clearInterval(id);
  }, [state.isPlaying, scheduleBuffers]);

  const playChunk = useCallback(
    (data: Uint8Array) => {
      if (isStoppedRef.current) return;
      const generationAtEnqueue = streamGenerationRef.current;

      pendingDecodeCountRef.current += 1;
      decodeQueueRef.current = decodeQueueRef.current
        .then(async () => {
          try {
            await decoderResetPromiseRef.current;

            if (generationAtEnqueue !== streamGenerationRef.current) {
              // Stale generation. resetForNewSong already zeroed pendingDecodeCountRef,
              // so do NOT decrement in finally — it would corrupt the new gen's counter.
              return;
            }

            const decoder = await getOrCreateDecoder(decoderOwnerRef.current);
            if (!decoder || isStoppedRef.current) return;

            const audio = ensureAudioContext();
            if (!audio || isStoppedRef.current) return;
            const { ctx, gain } = audio;

            const decoded = await decoder.decode(data);
            // Generation may have changed while awaiting decode. If so, resetForNewSong
            // already zeroed the counter — do NOT decrement in finally.
            if (generationAtEnqueue !== streamGenerationRef.current) return;
            if (
              !decoded ||
              !decoded.channelData ||
              decoded.channelData.length === 0 ||
              decoded.samplesDecoded === 0
            ) {
              return;
            }

            // Opus decode output is always 48kHz PCM.
            // Some browser/decoder combos have reported inconsistent sampleRate
            // metadata, which manifests as slow-motion playback when used for
            // timing. Use the stream's fixed rate for duration + AudioBuffer.
            const numSamples = decoded.samplesDecoded;
            const duration = numSamples / AUDIO_STREAM_SAMPLE_RATE;

            const audioBuffer = ctx.createBuffer(
              AUDIO_STREAM_CHANNELS,
              numSamples,
              AUDIO_STREAM_SAMPLE_RATE,
            );

            for (
              let ch = 0;
              ch < Math.min(decoded.channelData.length, AUDIO_STREAM_CHANNELS);
              ch++
            ) {
              audioBuffer.copyToChannel(new Float32Array(decoded.channelData[ch]), ch);
            }

            bufferQueueRef.current.push({ audioBuffer, duration });
            totalBufferedMsRef.current += duration * 1000;

            // Enforce max buffer
            while (
              totalBufferedMsRef.current > AUDIO_MAX_BUFFER_MS &&
              bufferQueueRef.current.length > 1
            ) {
              const dropped = bufferQueueRef.current.shift();
              if (dropped) {
                totalBufferedMsRef.current -= dropped.duration * 1000;
              }
            }

            // Keep a small startup buffer only for the first playback start.
            // For auto-advance transitions we skip local buffering to avoid
            // adding per-client lag on top of server-side prebuffer.
            const requiredStartBufferMs = hasStartedOnceRef.current
              ? 0
              : AUDIO_CLIENT_START_BUFFER_MS;
            const canStartByClock =
              syncStartedAtMsRef.current === null ||
              Date.now() >= syncStartedAtMsRef.current + requiredStartBufferMs;
            if (
              !playbackStartedRef.current &&
              totalBufferedMsRef.current >= requiredStartBufferMs &&
              canStartByClock
            ) {
              // Clear any pending deferred fade-in — the startup fade below
              // handles the gain ramp for the fresh-start / reconnect path.
              gainNeedsFadeInRef.current = false;
              gain.gain.cancelScheduledValues(ctx.currentTime);
              gain.gain.setValueAtTime(0, ctx.currentTime);
              gain.gain.linearRampToValueAtTime(
                desiredVolumeRef.current,
                ctx.currentTime + STARTUP_FADE_IN_SECONDS,
              );

              playbackStartedRef.current = true;
              hasStartedOnceRef.current = true;

              setState((prev) => ({
                ...prev,
                isPlaying: true,
                isBuffering: false,
              }));
            } else if (!playbackStartedRef.current) {
              setState((prev) => ({
                ...prev,
                isPlaying: false,
                isBuffering: true,
              }));
            }

            if (playbackStartedRef.current) {
              scheduleBuffers();
            }
          } finally {
            // Decrement only if still on the same generation — if the gen
            // changed (resetForNewSong/stop was called mid-decode), the counter
            // was already zeroed and we must not corrupt the new gen's count.
            if (generationAtEnqueue === streamGenerationRef.current) {
              pendingDecodeCountRef.current = Math.max(0, pendingDecodeCountRef.current - 1);
            }
          }
        })
        .catch((error: unknown) => {
          console.error("[audio-player] Decode error:", error);
        });
    },
    [ensureAudioContext, scheduleBuffers],
  );

  const stop = useCallback(() => {
    streamGenerationRef.current += 1;
    isStoppedRef.current = true;

    bufferQueueRef.current = [];
    totalBufferedMsRef.current = 0;
    nextPlayTimeRef.current = 0;
    playbackStartedRef.current = false;
    hasStartedOnceRef.current = false;
    gainNeedsFadeInRef.current = false;
    needsRebufferRef.current = false;
    pendingDecodeCountRef.current = 0;

    // Don't close AudioContext — browsers block creating a new one outside user gestures.
    // Instead, fade out and disconnect the old gain node (stops all scheduled sources)
    // and create a fresh one for the next stream.
    replaceGainNode();

    // Reset decoder with proper guard — chunks arriving during reset are dropped
    decoderResetPromiseRef.current = resetDecoder(decoderOwnerRef.current).catch(() => {
      // Decoder reset failed — safe to ignore, next decode will create a fresh one
    });

    decodeQueueRef.current = Promise.resolve();

    setState({ isPlaying: false, isBuffering: false });

    isStoppedRef.current = false;
  }, [replaceGainNode]);

  /**
   * Reset decoder and buffers for a new song arriving on the same HTTP stream.
   * Unlike stop(), this does NOT set isStoppedRef (so the HTTP read loop
   * continues processing incoming chunks), but it DOES increment
   * streamGenerationRef to invalidate in-flight decodes from the old song.
   * This prevents stale decoded audio from leaking into the new song's
   * buffer queue (which causes audible artifacts — "guitar"/noise overlay).
   */
  const resetForNewSong = useCallback(() => {
    // Invalidate in-flight decodes from the old song. playChunk checks
    // generationAtEnqueue !== streamGenerationRef.current and drops stale
    // results. Safe for the HTTP read loop — it uses playbackTokenRef, not
    // streamGenerationRef.
    streamGenerationRef.current += 1;

    bufferQueueRef.current = [];
    totalBufferedMsRef.current = 0;
    nextPlayTimeRef.current = 0;
    playbackStartedRef.current = false;
    gainNeedsFadeInRef.current = false;
    needsRebufferRef.current = false;
    // Old-gen decode chain links will see the stale generation and return early
    // without decrementing, so zero the counter explicitly here.
    pendingDecodeCountRef.current = 0;

    // Fade out and disconnect old gain node to stop scheduled audio from the old song
    replaceGainNode();

    // Reset decoder so it can accept fresh Ogg headers from the next song.
    // Chunks arriving during reset will await this promise in playChunk().
    decoderResetPromiseRef.current = resetDecoder(decoderOwnerRef.current).catch(() => {});

    // Drain old decode chain so in-flight decodes from the old song don't
    // push stale audio into the freshly cleared buffer queue.
    decodeQueueRef.current = Promise.resolve();

    setState({ isPlaying: false, isBuffering: false });
  }, [replaceGainNode]);

  const setVolume = useCallback((volume: number) => {
    const clamped = Math.max(0, Math.min(1, volume));
    desiredVolumeRef.current = clamped;

    const gain = gainNodeRef.current;
    if (gain) {
      gain.gain.setTargetAtTime(clamped, gain.context.currentTime, 0.01);
    }
  }, []);

  const setSyncAnchor = useCallback((startedAtMs: number | null) => {
    syncStartedAtMsRef.current = startedAtMs;
  }, []);

  return { playChunk, stop, resetForNewSong, setVolume, setSyncAnchor, activate, state };
}
