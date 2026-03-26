import type { AudioSeekedPayload, AudioStreamInfo, NowPlaying } from "@music-player/shared";
import {
  AUDIO_MAX_STALL_COMPENSATION_S,
  AUDIO_PIPELINE_COMPENSATION_S,
  AUDIO_STREAM_MAX_RECONNECT_ATTEMPTS,
  AUDIO_STREAM_RECONNECT_BASE_MS,
  AUDIO_STREAM_RECONNECT_MAX_MS,
  AUDIO_STREAM_SLOW_RETRY_MS,
  AUDIO_STREAM_WATCHDOG_MS,
  SocketEvent,
} from "@music-player/shared";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { socket } from "../lib/socket.js";
import { useStreamProgress } from "./useStreamProgress.js";

const AUDIO_STREAM_URL = "/audio/stream";
const AUDIO_PROGRESS_SYNC_INTERVAL_MS = 100;
const AUDIO_BUFFERING_GRACE_MS = 300;

type StreamState = "idle" | "buffering" | "playing" | "paused" | "error";

interface UseAudioStreamReturn {
  streamState: StreamState;
  currentTime: number;
  streamInfo: AudioStreamInfo | null;
  error: string | null;
  setVolume: (volume: number) => void;
  startListening: () => void;
  stopListening: () => void;
}

/**
 * Adjust a server timestamp to client-clock terms using the server's Date.now().
 * Without this, clock skew between server and client causes mid-join desync.
 * Formula: adjustedTs = serverTs + (clientNow - serverNow)
 */
function adjustServerTimestamp(serverTs: number, serverNow?: number): number {
  if (serverNow == null) return serverTs;
  return serverTs + (Date.now() - serverNow);
}

function normalizeStartedAt(startedAtMs: number | null, serverNow?: number): number | null {
  if (startedAtMs === null) return null;
  const adjusted = adjustServerTimestamp(startedAtMs, serverNow);
  return Math.min(adjusted, Date.now());
}

function getSongStreamInfo(song?: NowPlaying | null): AudioStreamInfo | null {
  if (!song || song.stream_state !== "ready") return null;
  if (!song.audio_stream_id || !song.audio_format || !song.audio_mime_type) return null;

  return {
    youtubeId: song.youtube_id,
    title: song.title,
    thumbnailUrl: song.thumbnail_url,
    durationSeconds: song.duration_seconds,
    streamId: song.audio_stream_id,
    format: song.audio_format,
    mimeType: song.audio_mime_type,
    startedAt: normalizeStartedAt(song.started_at_ms ?? null, song.server_now_ms),
  };
}

function buildStreamUrl(streamInfo: AudioStreamInfo, clientId: string): string {
  const url = new URL(AUDIO_STREAM_URL, window.location.origin);
  url.searchParams.set("streamId", streamInfo.streamId);
  url.searchParams.set("format", streamInfo.format);
  url.searchParams.set("clientId", clientId);
  return url.toString();
}

function clampTime(value: number, durationSeconds: number | null): number {
  const bounded = Math.max(0, value);
  if (!durationSeconds || durationSeconds <= 0) {
    return bounded;
  }
  return Math.min(bounded, durationSeconds);
}

export function useAudioStream(activeSong?: NowPlaying | null): UseAudioStreamReturn {
  const queryClient = useQueryClient();
  const [streamInfo, setStreamInfo] = useState<AudioStreamInfo | null>(() =>
    getSongStreamInfo(activeSong),
  );
  const [error, setError] = useState<string | null>(null);
  const [isListening, setIsListening] = useState(false);
  const [nativeState, setNativeState] = useState<"idle" | "buffering" | "playing">("idle");

  const activeSongRef = useRef(activeSong);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const isListeningRef = useRef(false);
  const streamInfoRef = useRef<AudioStreamInfo | null>(streamInfo);
  const currentYoutubeIdRef = useRef<string | null>(activeSong?.youtube_id ?? null);
  const streamClientIdRef = useRef<string>(`web-${crypto.randomUUID()}`);
  const latestSeekVersionRef = useRef(0);
  const loadedStreamIdRef = useRef<string | null>(null);
  const positionBaseSecondsRef = useRef(0);
  const progressSyncTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const bufferingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const playRequestedAtRef = useRef<number | null>(null);
  const waitingStartedAtRef = useRef<number | null>(null);
  const reconnectAttemptsRef = useRef(0);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const slowRetryTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const watchdogTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Guards against the browser's waiting/playing cycle triggered by the
  // startup compensation seek. Without this, the seek fires a "waiting" event
  // that gets misinterpreted as a network stall, causing double-compensation
  // and progress bar jumps (e.g. 0:03 → 0:06 → loading → 0:04).
  const startupSeekingRef = useRef(false);

  const youtubeId = activeSong?.youtube_id ?? null;
  const pausedAtSeconds = activeSong?.paused_at_seconds ?? null;
  const songStreamState = activeSong?.stream_state ?? null;
  const progressIsActive =
    isListening &&
    youtubeId !== null &&
    songStreamState !== "paused" &&
    streamInfo?.startedAt !== null &&
    nativeState !== "playing";

  const { currentTime, setCurrentTime } = useStreamProgress(
    streamInfo?.startedAt ?? null,
    streamInfo?.durationSeconds ?? null,
    progressIsActive,
    songStreamState === "paused",
    pausedAtSeconds,
  );

  activeSongRef.current = activeSong;
  isListeningRef.current = isListening;
  streamInfoRef.current = streamInfo;

  const derivePositionBase = useCallback((info: AudioStreamInfo | null, audioTime = 0): number => {
    if (!info?.startedAt) return 0;
    return Math.max(0, (Date.now() - info.startedAt) / 1000 - audioTime);
  }, []);

  const syncCurrentTimeFromAudio = useCallback((): void => {
    const audio = audioRef.current;
    const info = streamInfoRef.current;
    if (!audio || !info) return;

    setCurrentTime(
      clampTime(
        positionBaseSecondsRef.current + Math.max(0, audio.currentTime),
        info.durationSeconds,
      ),
    );
  }, [setCurrentTime]);

  const clearPendingBuffering = useCallback((): void => {
    if (bufferingTimerRef.current) {
      clearTimeout(bufferingTimerRef.current);
      bufferingTimerRef.current = null;
    }
  }, []);

  const scheduleBufferingState = useCallback((): void => {
    clearPendingBuffering();
    bufferingTimerRef.current = setTimeout(() => {
      bufferingTimerRef.current = null;
      if (!isListeningRef.current) return;
      setNativeState((current) => (current === "playing" ? "buffering" : current));
    }, AUDIO_BUFFERING_GRACE_MS);
  }, [clearPendingBuffering]);

  const clearReconnectTimer = useCallback((): void => {
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
  }, []);

  const clearSlowRetry = useCallback((): void => {
    if (slowRetryTimerRef.current) {
      clearInterval(slowRetryTimerRef.current);
      slowRetryTimerRef.current = null;
    }
  }, []);

  const clearWatchdog = useCallback((): void => {
    if (watchdogTimerRef.current) {
      clearTimeout(watchdogTimerRef.current);
      watchdogTimerRef.current = null;
    }
  }, []);

  const resetWatchdog = useCallback((): void => {
    clearWatchdog();
    if (!isListeningRef.current) return;
    watchdogTimerRef.current = setTimeout(() => {
      watchdogTimerRef.current = null;
      if (!isListeningRef.current || !streamInfoRef.current) return;
      console.warn("[audio] Watchdog: no data received, triggering reconnect");
      // Clear stall state to prevent double compensation on reconnect
      waitingStartedAtRef.current = null;
      // Force a new connection by clearing the loaded stream ID
      loadedStreamIdRef.current = null;
      const info = streamInfoRef.current;
      if (info && reconnectAttemptsRef.current < AUDIO_STREAM_MAX_RECONNECT_ATTEMPTS) {
        reconnectAttemptsRef.current++;
        setNativeState("buffering");
        void playStreamRef.current?.(info);
      } else if (info) {
        console.warn("[audio] Watchdog: fast reconnects exhausted, switching to slow retry");
        setNativeState("buffering");
        startSlowRetryRef.current?.();
      } else {
        setError("Connection lost. Tap listen to retry.");
      }
    }, AUDIO_STREAM_WATCHDOG_MS);
  }, [clearWatchdog]);

  // Mutable refs so watchdog/reconnect can call functions without circular deps
  const playStreamRef = useRef<((info: AudioStreamInfo) => Promise<void>) | null>(null);
  const startSlowRetryRef = useRef<(() => void) | null>(null);

  const ensureAudioElement = useCallback((): HTMLAudioElement => {
    if (audioRef.current) {
      return audioRef.current;
    }

    const audio = new Audio();
    audio.preload = "auto";

    const handlePlayableProgress = (): void => {
      const info = streamInfoRef.current;
      if (!info) return;
      positionBaseSecondsRef.current = derivePositionBase(info, audio.currentTime);
      syncCurrentTimeFromAudio();
    };

    audio.addEventListener("playing", () => {
      if (!isListeningRef.current) return;
      clearPendingBuffering();

      // If we're resuming from a startup-compensation seek, skip all
      // compensation logic — the seek already placed us correctly.
      if (startupSeekingRef.current) {
        startupSeekingRef.current = false;
        waitingStartedAtRef.current = null;
        handlePlayableProgress();
        setNativeState("playing");
        setError(null);
        reconnectAttemptsRef.current = 0;
        clearReconnectTimer();
        clearSlowRetry();
        resetWatchdog();
        return;
      }

      // Startup-delay compensation for mid-join and seek: the server sliced
      // the replay buffer at the wall-clock position when the HTTP request
      // arrived. Between that moment and the browser's "playing" event,
      // decode startup + network latency elapses. Seek forward by that gap
      // so the client hears the same sample as all other listeners.
      const reqAt = playRequestedAtRef.current;
      if (reqAt !== null) {
        const startupDelaySec = (Date.now() - reqAt) / 1000;
        playRequestedAtRef.current = null;
        const info = streamInfoRef.current;
        const expectedSec = info?.startedAt ? (Date.now() - info.startedAt) / 1000 : 0;
        // Compensate for both network/decode delay AND the browser's hidden
        // audio output pipeline latency (~200-500 ms between audio.currentTime
        // advancing and sound reaching speakers).
        const seekTo = startupDelaySec + AUDIO_PIPELINE_COMPENSATION_S;
        if (seekTo > 0 && audio.currentTime < seekTo) {
          console.log(
            `[audio-sync] compensation: delay=${startupDelaySec.toFixed(3)}s, pipeline=${AUDIO_PIPELINE_COMPENSATION_S}s, seekTo=${seekTo.toFixed(3)}s, expected=${expectedSec.toFixed(3)}s`,
          );
          // Mark that we're seeking for startup compensation so the
          // resulting waiting→playing cycle doesn't trigger stall recovery.
          startupSeekingRef.current = true;
          audio.currentTime = seekTo;
          // Don't update progress or state yet — the seeked→playing
          // handler above will finalize once the seek completes.
          return;
        }
        console.log(
          `[audio-sync] skip compensation: delay=${startupDelaySec.toFixed(3)}s, audioTime=${audio.currentTime.toFixed(3)}s, expected=${expectedSec.toFixed(3)}s`,
        );
      }

      // Buffer underrun recovery: if the browser stalled and resumed,
      // the audio fell behind by the stall duration. Seek forward to
      // re-sync with other listeners. Capped to avoid overshooting into
      // un-buffered territory (e.g. after phone sleep).
      const waitStart = waitingStartedAtRef.current;
      if (waitStart !== null) {
        const rawStallSec = (Date.now() - waitStart) / 1000;
        waitingStartedAtRef.current = null;
        const stallSec = Math.min(rawStallSec, AUDIO_MAX_STALL_COMPENSATION_S);
        if (stallSec > 0.15) {
          audio.currentTime += stallSec;
        }
      }

      handlePlayableProgress();
      setNativeState("playing");
      setError(null);
      // Successful playback — reset reconnect counter and arm watchdog
      reconnectAttemptsRef.current = 0;
      clearReconnectTimer();
      clearSlowRetry();
      resetWatchdog();
    });

    audio.addEventListener("waiting", () => {
      if (!isListeningRef.current) return;
      // Ignore waiting events caused by the startup compensation seek —
      // these are not real network stalls and should not trigger recovery.
      if (startupSeekingRef.current) return;
      if (waitingStartedAtRef.current === null) {
        waitingStartedAtRef.current = Date.now();
      }
      scheduleBufferingState();
    });

    audio.addEventListener("stalled", () => {
      if (!isListeningRef.current) return;
      if (startupSeekingRef.current) return;
      scheduleBufferingState();
    });

    audio.addEventListener("error", () => {
      if (!isListeningRef.current) return;
      clearPendingBuffering();
      clearWatchdog();
      // Clear stall state so reconnect startup-delay compensation doesn't
      // stack with stall recovery on the next "playing" event (fix: double compensation).
      waitingStartedAtRef.current = null;

      const info = streamInfoRef.current;
      if (info && reconnectAttemptsRef.current < AUDIO_STREAM_MAX_RECONNECT_ATTEMPTS) {
        const attempt = reconnectAttemptsRef.current;
        reconnectAttemptsRef.current++;
        const delay = Math.min(
          AUDIO_STREAM_RECONNECT_BASE_MS * 2 ** attempt,
          AUDIO_STREAM_RECONNECT_MAX_MS,
        );
        console.warn(
          `[audio] Stream error, reconnecting in ${delay}ms (attempt ${attempt + 1}/${AUDIO_STREAM_MAX_RECONNECT_ATTEMPTS})`,
        );
        setNativeState("buffering");
        reconnectTimerRef.current = setTimeout(() => {
          reconnectTimerRef.current = null;
          if (!isListeningRef.current || !streamInfoRef.current) return;
          loadedStreamIdRef.current = null;
          void playStreamRef.current?.(streamInfoRef.current);
        }, delay);
      } else if (info) {
        console.warn("[audio] Fast reconnects exhausted, switching to slow retry");
        setNativeState("buffering");
        startSlowRetryRef.current?.();
      } else {
        setError("Connection lost. Tap listen to retry.");
      }
    });

    audio.addEventListener("timeupdate", () => {
      clearPendingBuffering();
      resetWatchdog();
      syncCurrentTimeFromAudio();
    });
    audio.addEventListener("canplay", clearPendingBuffering);
    audio.addEventListener("canplaythrough", clearPendingBuffering);
    audio.addEventListener("loadeddata", handlePlayableProgress);
    audio.addEventListener("seeked", () => {
      handlePlayableProgress();
      // Complete startup compensation if the seek landed without a
      // waiting→playing cycle (browser had enough buffered data).
      if (startupSeekingRef.current) {
        startupSeekingRef.current = false;
        waitingStartedAtRef.current = null;
        setNativeState("playing");
        setError(null);
        reconnectAttemptsRef.current = 0;
        clearReconnectTimer();
        resetWatchdog();
      }
    });

    // Stream closed cleanly (server ended the HTTP response). This fires
    // when the chunked response finishes — e.g. FFmpeg retry resets the
    // stream, or the connection drops after buffered data plays out.
    // Without this handler the audio just goes silent and only the 15s
    // watchdog eventually catches it.
    audio.addEventListener("ended", () => {
      if (!isListeningRef.current) return;
      const info = streamInfoRef.current;
      if (!info) return;
      console.log("[audio] Stream ended — reconnecting immediately");
      clearWatchdog();
      waitingStartedAtRef.current = null;
      loadedStreamIdRef.current = null;
      reconnectAttemptsRef.current = 0;
      setNativeState("buffering");
      void playStreamRef.current?.(info);
    });

    audioRef.current = audio;
    return audio;
  }, [
    clearPendingBuffering,
    clearReconnectTimer,
    clearSlowRetry,
    clearWatchdog,
    derivePositionBase,
    resetWatchdog,
    scheduleBufferingState,
    syncCurrentTimeFromAudio,
  ]);

  const clearAudioSource = useCallback((): void => {
    const audio = audioRef.current;
    if (!audio) return;

    clearPendingBuffering();
    clearReconnectTimer();
    clearSlowRetry();
    clearWatchdog();
    playRequestedAtRef.current = null;
    waitingStartedAtRef.current = null;
    startupSeekingRef.current = false;
    reconnectAttemptsRef.current = 0;
    audio.pause();
    audio.removeAttribute("src");
    audio.load();
    loadedStreamIdRef.current = null;
    positionBaseSecondsRef.current = 0;
  }, [clearPendingBuffering, clearReconnectTimer, clearSlowRetry, clearWatchdog]);

  const setVolume = useCallback(
    (volume: number): void => {
      const audio = ensureAudioElement();
      audio.volume = Math.max(0, Math.min(1, volume));
    },
    [ensureAudioElement],
  );

  const playStream = useCallback(
    async (nextStreamInfo: AudioStreamInfo): Promise<void> => {
      const audio = ensureAudioElement();
      const nextSrc = buildStreamUrl(nextStreamInfo, streamClientIdRef.current);

      if (loadedStreamIdRef.current !== nextStreamInfo.streamId || audio.src !== nextSrc) {
        positionBaseSecondsRef.current = derivePositionBase(nextStreamInfo, 0);

        // Startup-delay compensation: track when the HTTP request is made so
        // the "playing" handler can seek forward by the decode/network latency.
        // This applies to ALL listeners (not just mid-join) because even the
        // first clients take 500ms–1.5s to connect + decode after audio:ready.
        // Without this, normal listeners lag behind mid-joiners by that gap.
        playRequestedAtRef.current = Date.now();

        audio.src = nextSrc;
        audio.load();
        loadedStreamIdRef.current = nextStreamInfo.streamId;
        setNativeState("buffering");
      }

      try {
        await audio.play();
      } catch {
        setError("Audio is ready. Tap listen again if playback stays paused.");
      }
    },
    [derivePositionBase, ensureAudioElement],
  );

  playStreamRef.current = playStream;

  const stopListening = useCallback((): void => {
    clearAudioSource();
    setIsListening(false);
    setNativeState("idle");
    setError(null);
  }, [clearAudioSource]);

  const startSlowRetry = useCallback((): void => {
    clearSlowRetry();
    slowRetryTimerRef.current = setInterval(() => {
      if (!isListeningRef.current || !streamInfoRef.current) {
        clearSlowRetry();
        return;
      }
      console.log("[audio] Slow retry: attempting reconnect");
      reconnectAttemptsRef.current = 0;
      loadedStreamIdRef.current = null;
      void playStreamRef.current?.(streamInfoRef.current);
    }, AUDIO_STREAM_SLOW_RETRY_MS);
  }, [clearSlowRetry]);

  startSlowRetryRef.current = startSlowRetry;

  const startListening = useCallback((): void => {
    setError(null);
    clearReconnectTimer();
    clearSlowRetry();
    reconnectAttemptsRef.current = 0;
    setIsListening(true);

    const nextInfo = streamInfoRef.current ?? getSongStreamInfo(activeSongRef.current);
    if (nextInfo) {
      void playStream(nextInfo);
    } else {
      ensureAudioElement();
      setNativeState(youtubeId ? "buffering" : "idle");
    }
  }, [clearReconnectTimer, clearSlowRetry, ensureAudioElement, playStream, youtubeId]);

  // When tab returns from background, retry audio if stream is stalled.
  // Mobile browsers kill HTTP streams while backgrounded.
  useEffect(() => {
    if (typeof document === "undefined") return;

    function onVisibilityChange(): void {
      if (document.visibilityState !== "visible") return;
      if (!isListeningRef.current || !streamInfoRef.current) return;

      const audio = audioRef.current;
      const isStuck = !audio || audio.paused || audio.readyState < 2;
      if (!isStuck) return;

      console.log("[audio] Tab visible + stream stalled — triggering reconnect");
      reconnectAttemptsRef.current = 0;
      clearReconnectTimer();
      clearSlowRetry();
      clearWatchdog();
      loadedStreamIdRef.current = null;
      setNativeState("buffering");
      void playStreamRef.current?.(streamInfoRef.current);
    }

    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [clearReconnectTimer, clearSlowRetry, clearWatchdog]);

  useEffect(() => {
    function onAudioReady(info: AudioStreamInfo): void {
      if (currentYoutubeIdRef.current && currentYoutubeIdRef.current !== info.youtubeId) {
        return;
      }

      const normalizedInfo = {
        ...info,
        startedAt: normalizeStartedAt(info.startedAt, info.serverNow),
      };

      currentYoutubeIdRef.current = info.youtubeId;
      setStreamInfo(normalizedInfo);
      setError(null);
      queryClient.invalidateQueries({ queryKey: ["now-playing"] });

      if (isListeningRef.current) {
        void playStream(normalizedInfo);
      }
    }

    function onAudioPaused(payload: { youtubeId: string; pausedAtSeconds: number }): void {
      if (currentYoutubeIdRef.current !== payload.youtubeId) return;

      clearAudioSource();
      positionBaseSecondsRef.current = payload.pausedAtSeconds;
      setCurrentTime(payload.pausedAtSeconds);
      setError(null);
      queryClient.invalidateQueries({ queryKey: ["now-playing"] });
    }

    function onAudioSeeked(payload: AudioSeekedPayload): void {
      if (currentYoutubeIdRef.current !== payload.youtubeId) return;
      if (payload.version <= latestSeekVersionRef.current) return;
      latestSeekVersionRef.current = payload.version;

      setCurrentTime(payload.seekSeconds);
      positionBaseSecondsRef.current = payload.seekSeconds;
      setError(null);

      setStreamInfo((prev) => {
        const nextInfo = prev
          ? {
              ...prev,
              startedAt: normalizeStartedAt(payload.startedAtMs, payload.serverNow),
              streamId: payload.streamId ?? prev.streamId,
              format: payload.format ?? prev.format,
              mimeType: payload.mimeType ?? prev.mimeType,
            }
          : null;

        if (nextInfo && isListeningRef.current && songStreamState !== "paused") {
          void playStream(nextInfo);
        }

        return nextInfo;
      });

      queryClient.invalidateQueries({ queryKey: ["now-playing"] });
    }

    function onAudioFinished(): void {
      currentYoutubeIdRef.current = null;
      clearAudioSource();
      setStreamInfo(null);
      setCurrentTime(0);
      setNativeState(isListeningRef.current ? "buffering" : "idle");
      queryClient.invalidateQueries({ queryKey: ["now-playing"] });
    }

    function onAudioError(payload: { message: string }): void {
      currentYoutubeIdRef.current = null;
      clearAudioSource();
      setError(payload.message);
      setStreamInfo(null);
      setCurrentTime(0);
    }

    socket.on(SocketEvent.AUDIO_READY, onAudioReady);
    socket.on(SocketEvent.AUDIO_PAUSED, onAudioPaused);
    socket.on(SocketEvent.AUDIO_SEEKED, onAudioSeeked);
    socket.on(SocketEvent.AUDIO_FINISHED, onAudioFinished);
    socket.on(SocketEvent.AUDIO_ERROR, onAudioError);

    return () => {
      socket.off(SocketEvent.AUDIO_READY, onAudioReady);
      socket.off(SocketEvent.AUDIO_PAUSED, onAudioPaused);
      socket.off(SocketEvent.AUDIO_SEEKED, onAudioSeeked);
      socket.off(SocketEvent.AUDIO_FINISHED, onAudioFinished);
      socket.off(SocketEvent.AUDIO_ERROR, onAudioError);
    };
  }, [clearAudioSource, playStream, queryClient, setCurrentTime, songStreamState]);

  useEffect(() => {
    if (progressSyncTimerRef.current) {
      clearInterval(progressSyncTimerRef.current);
      progressSyncTimerRef.current = null;
    }

    if (!isListening || nativeState !== "playing" || !streamInfo) {
      return;
    }

    progressSyncTimerRef.current = setInterval(
      syncCurrentTimeFromAudio,
      AUDIO_PROGRESS_SYNC_INTERVAL_MS,
    );

    return () => {
      clearPendingBuffering();
      if (progressSyncTimerRef.current) {
        clearInterval(progressSyncTimerRef.current);
        progressSyncTimerRef.current = null;
      }
    };
  }, [clearPendingBuffering, isListening, nativeState, streamInfo, syncCurrentTimeFromAudio]);

  useEffect(() => {
    currentYoutubeIdRef.current = youtubeId;

    if (!youtubeId) {
      clearAudioSource();
      setStreamInfo(null);
      setCurrentTime(0);
      setNativeState("idle");
      return;
    }

    const derivedInfo = getSongStreamInfo(activeSong);
    if (derivedInfo) {
      setStreamInfo(derivedInfo);
      if (isListening) {
        void playStream(derivedInfo);
      }
      return;
    }

    if (songStreamState === "paused") {
      clearAudioSource();
      if (typeof pausedAtSeconds === "number") {
        setCurrentTime(pausedAtSeconds);
      }
      return;
    }

    if (streamInfoRef.current?.youtubeId !== youtubeId) {
      clearAudioSource();
      setStreamInfo(null);
      setCurrentTime(0);
    }

    if (isListening) {
      setNativeState("buffering");
    }
  }, [
    activeSong,
    clearAudioSource,
    isListening,
    pausedAtSeconds,
    playStream,
    setCurrentTime,
    songStreamState,
    youtubeId,
  ]);

  useEffect(() => {
    return () => {
      clearAudioSource();
    };
  }, [clearAudioSource]);

  let streamState: StreamState;
  if (error) {
    streamState = "error";
  } else if (songStreamState === "paused" && youtubeId) {
    streamState = "paused";
  } else if (!isListening || !youtubeId) {
    streamState = "idle";
  } else if (nativeState === "playing") {
    streamState = "playing";
  } else {
    streamState = "buffering";
  }

  return {
    streamState,
    currentTime,
    streamInfo,
    error,
    setVolume,
    startListening,
    stopListening,
  };
}
