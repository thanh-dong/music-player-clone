import type { NowPlaying } from "@music-player/shared";
import { Maximize2, PictureInPicture2, Volume2, VolumeX, X } from "lucide-react";
import type React from "react";
import { useCallback, useEffect, useRef, useState } from "react";

/** Drift threshold before the manual sync button does anything (seconds). */
const SYNC_DRIFT_THRESHOLD_S = 1;
/** Seek close to the buffered tail without risking an immediate stall. */
const SYNC_SEEK_MARGIN_S = 0.15;
/** Minimum seconds of buffered data required before startup sync will proceed.
 *  Ensures enough headroom so playback doesn't immediately stall after seeking. */
const STARTUP_SYNC_MIN_BUFFER_S = 2;

/** Interval for the auto-play poller (ms). */
const AUTO_PLAY_POLL_MS = 100;

interface KaraokeOverlayProps {
  onClose: () => void;
  song: NowPlaying | null;
  videoReady: boolean;
  videoStartedAtMs: number | null;
  videoCodecs: string | null;
  videoVolume: number;
  videoMuted: boolean;
  onVideoVolumeChange: (volume: number) => void;
  onVideoMuteToggle: () => void;
  pictureInPictureRef?: React.MutableRefObject<(() => Promise<void>) | null>;
  /** Controls CSS visibility — component stays mounted to keep MSE and audio mute alive. */
  isVisible: boolean;
}

/**
 * Floating video overlay for karaoke mode.
 *
 * Streams fMP4 data via a dedicated HTTP connection into a MediaSource SourceBuffer.
 * The server pushes init + media segments through the persistent HTTP stream.
 * Late joiners receive all buffered segments on connect, then seek to the live position
 * based on `videoStartedAtMs`.
 *
 * Fullscreen via the native requestFullscreen API.
 * Volume slider controls the video element volume directly.
 * On song change (key prop changes), old MediaSource is torn down before new one starts.
 */
export function KaraokeOverlay({
  onClose,
  song,
  videoReady,
  videoStartedAtMs,
  videoCodecs,
  videoVolume,
  videoMuted,
  onVideoVolumeChange,
  onVideoMuteToggle,
  pictureInPictureRef,
  isVisible,
}: KaraokeOverlayProps): React.ReactNode {
  const videoRef = useRef<HTMLVideoElement>(null);
  const mediaSourceRef = useRef<MediaSource | null>(null);
  const sourceBufferRef = useRef<SourceBuffer | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const pendingSegmentsRef = useRef<ArrayBuffer[]>([]);
  /** Guard against state updates after the effect cleanup runs. */
  const destroyedRef = useRef(false);
  /** Whether late-join seek has already been applied. */
  const lateJoinAppliedRef = useRef(false);
  /** Timer for delayed sync after CDN reconnect (cleared on cleanup). */
  const reconnectSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Stable ref to handleSync so the MSE effect can call it without stale closure. */
  const handleSyncRef = useRef<() => "started" | "waiting" | "noop">(() => "noop");
  /** True once video has actually played — gates reconnect sync so it never fires during initial "Preparing". */
  const videoHasPlayedRef = useRef(false);
  /**
   * Ref for videoStartedAtMs — keeps attemptLateJoinSeek stable (no deps).
   * The prop itself is also in the MSE effect deps so the effect re-runs
   * on session change (fixes auto-advance when VIDEO_READY arrives before
   * React processes the NOWPLAYING_CHANGED key change).
   */
  const videoStartedAtMsRef = useRef(videoStartedAtMs);
  videoStartedAtMsRef.current = videoStartedAtMs;
  /** Shown during sync seeks to cover the jump visually.
   *  Only true for mid-connect auto sync and manual SYNC button — never during "Preparing". */
  const [isSyncing, setIsSyncing] = useState(false);
  /** True once the video element has actually started playing (not just "ready on server"). */
  const [isVideoPlaying, setIsVideoPlaying] = useState(false);
  /** Ref for isVisible so the auto-play poller can read it without effect deps. */
  const isVisibleRef = useRef(isVisible);
  isVisibleRef.current = isVisible;
  /** True while the first open-on-mid-song sync is still settling playback. */
  const startupSyncInFlightRef = useRef(false);
  /** True after the user opens mid-song and we are waiting for enough buffered data to sync once. */
  const startupSyncPendingRef = useRef(false);
  /** Brief grace period after startup sync so reconnect logic cannot fire a second sync. */
  const startupSyncCooldownUntilRef = useRef(0);

  // Sync volume to video element
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = videoMuted;
    video.volume = videoMuted ? 0 : videoVolume;
  }, [videoMuted, videoVolume]);

  /** Try to drain one item from the pending queue. */
  const drainPendingQueue = useCallback((): void => {
    const sb = sourceBufferRef.current;
    const video = videoRef.current;
    // Stop if SourceBuffer gone, busy, queue empty, or video in error state
    if (!sb || sb.updating || pendingSegmentsRef.current.length === 0) return;
    if (video?.error) {
      console.error("[KaraokeOverlay] Video in error state, clearing queue:", video.error.code);
      pendingSegmentsRef.current = [];
      return;
    }

    const next = pendingSegmentsRef.current.shift();
    if (!next) return;

    try {
      sb.appendBuffer(next);
    } catch (err) {
      if (err instanceof DOMException && err.name === "QuotaExceededError") {
        // Drop this segment — proactive eviction will make room, next segment will work
        console.warn(
          "[KaraokeOverlay] QuotaExceeded, dropping segment (proactive eviction will catch up)",
        );
        return;
      }
      console.error("[KaraokeOverlay] drain appendBuffer error:", err);
    }
  }, []);

  /** Append an ArrayBuffer to the SourceBuffer, or queue it if the buffer is null/updating. */
  const appendToSourceBuffer = useCallback(
    (data: ArrayBuffer): void => {
      const sb = sourceBufferRef.current;
      if (!sb || sb.updating) {
        pendingSegmentsRef.current.push(data);
        return;
      }

      try {
        sb.appendBuffer(data);
      } catch (err) {
        if (err instanceof DOMException && err.name === "QuotaExceededError") {
          // Drop this segment — proactive eviction will make room, next segment will work
          console.warn(
            "[KaraokeOverlay] QuotaExceeded, dropping segment (proactive eviction will catch up)",
          );
          return;
        }
        console.error("[KaraokeOverlay] appendBuffer error:", err);
        const video = videoRef.current;
        if (video?.error) {
          pendingSegmentsRef.current = [];
          return;
        }
        pendingSegmentsRef.current.unshift(data);
        queueMicrotask(drainPendingQueue);
      }
    },
    [drainPendingQueue],
  );

  /**
   * Late-join sync: seek to the elapsed position BEFORE playing.
   * Called from the auto-play poller when buffered data is available.
   * Shows "Syncing..." overlay during the seek+buffer phase.
   * Returns true if a seek was initiated (caller should NOT play yet).
   *
   * Uses videoStartedAtMsRef (not the prop directly) so this callback
   * is stable and doesn't cause the MSE effect to tear down and rebuild.
   */
  const attemptLateJoinSeek = useCallback((video: HTMLVideoElement): boolean => {
    const startedAt = videoStartedAtMsRef.current;
    if (lateJoinAppliedRef.current || !startedAt) return false;
    if (video.buffered.length === 0) return false;

    const elapsed = (Date.now() - startedAt) / 1000;
    if (elapsed <= SYNC_DRIFT_THRESHOLD_S) {
      lateJoinAppliedRef.current = true;
      return false; // no seek needed, just play normally
    }

    const bufferedEnd = video.buffered.end(video.buffered.length - 1);
    const target = Math.min(elapsed, bufferedEnd - SYNC_SEEK_MARGIN_S);
    if (target <= 0) return false;

    lateJoinAppliedRef.current = true;
    video.currentTime = target;
    // Don't play yet — the seeked handler will call play() once seek completes.
    video.addEventListener(
      "seeked",
      function onSeeked() {
        if (destroyedRef.current) return;
        video.play().catch((err: unknown) => {
          console.warn("[KaraokeOverlay] post-sync play blocked:", err);
        });
      },
      { once: true },
    );
    return true; // seek initiated, don't play yet
  }, []);

  // Core MSE setup + HTTP stream + auto-play poller.
  // Only runs when videoReady is true AND we have the server-reported codec string,
  // which ensures (a) the correct codec is used and (b) the server has prebuffered
  // segments before the HTTP stream starts — eliminating the sourceopen race.
  // biome-ignore lint/correctness/useExhaustiveDependencies: videoStartedAtMs is intentionally in deps to force teardown+rebuild on session change (fixes auto-advance race where VIDEO_READY arrives before React processes the key change)
  useEffect(() => {
    if (!videoReady || !videoCodecs) return;

    destroyedRef.current = false;
    lateJoinAppliedRef.current = false;
    videoHasPlayedRef.current = false;
    startupSyncInFlightRef.current = false;
    startupSyncPendingRef.current = false;
    startupSyncCooldownUntilRef.current = 0;
    pendingSegmentsRef.current = [];
    setIsSyncing(false);

    const video = videoRef.current;
    if (!video) return;

    if (!MediaSource.isTypeSupported(videoCodecs)) {
      console.error("[KaraokeOverlay] Codec not supported:", videoCodecs);
      return;
    }

    const ms = new MediaSource();
    mediaSourceRef.current = ms;
    const url = URL.createObjectURL(ms);
    objectUrlRef.current = url;
    video.src = url;

    ms.addEventListener("sourceopen", function onSourceOpen() {
      if (destroyedRef.current) return;
      ms.removeEventListener("sourceopen", onSourceOpen);

      let sb: SourceBuffer;
      try {
        sb = ms.addSourceBuffer(videoCodecs);
        sb.mode = "segments";
      } catch (err) {
        console.error("[KaraokeOverlay] addSourceBuffer error:", err);
        return;
      }
      sourceBufferRef.current = sb;

      sb.addEventListener("updateend", () => {
        if (destroyedRef.current) return;

        // Proactive eviction: remove data more than 30s behind playhead
        const video = videoRef.current;
        if (video && !sb.updating && video.currentTime > 30) {
          const evictEnd = video.currentTime - 30;
          if (sb.buffered.length > 0 && sb.buffered.start(0) < evictEnd) {
            try {
              sb.remove(0, evictEnd);
              return; // updateend will fire again after remove completes → then drain queue
            } catch {
              // remove failed, continue to drain
            }
          }
        }

        drainPendingQueue();
      });

      // Flush any data that arrived before sourceopen
      drainPendingQueue();
    });

    // Connect HTTP video stream — fMP4 data arrives as binary chunks
    const abortController = new AbortController();
    const clientId = `video-${crypto.randomUUID().slice(0, 8)}`;

    void (async () => {
      try {
        const response = await fetch(`/video/stream?clientId=${clientId}`, {
          signal: abortController.signal,
        });

        if (!response.ok || !response.body) {
          console.error("[KaraokeOverlay] Video stream request failed:", response.status);
          return;
        }

        const reader = response.body.getReader();

        // Accumulation buffer for length-delimited framing
        let buf = new Uint8Array(0);
        // Track chunk arrival for CDN reconnect detection.
        // Start at 0 so the very first chunk is never treated as a gap.
        let lastChunkTime = 0;
        let reconnectSyncFired = false;

        while (true) {
          const { done, value } = await reader.read();
          if (done || destroyedRef.current) break;
          if (!value || value.byteLength === 0) continue;

          // Detect stream gap (CDN reconnect): data arriving after a stall.
          // Pause + mute + show overlay immediately, fire handleSync after 200ms.
          // Fires once per reconnect — resets when normal flow resumes.
          const now = Date.now();
          const gap = lastChunkTime > 0 ? now - lastChunkTime : 0;
          lastChunkTime = now;
          const startedAt = videoStartedAtMsRef.current;
          const elapsed = startedAt ? (now - startedAt) / 1000 : 0;
          const drift = elapsed - video.currentTime;

          if (
            gap > 2000 &&
            videoHasPlayedRef.current &&
            lateJoinAppliedRef.current &&
            !startupSyncInFlightRef.current &&
            Date.now() >= startupSyncCooldownUntilRef.current &&
            Math.abs(drift) > SYNC_DRIFT_THRESHOLD_S &&
            !reconnectSyncFired
          ) {
            reconnectSyncFired = true;
            video.pause();
            reconnectSyncTimerRef.current = setTimeout(() => {
              reconnectSyncTimerRef.current = null;
              if (destroyedRef.current) return;
              const syncResult = handleSyncRef.current();
              if (syncResult === "noop" && video.paused) {
                video.play().catch((err: unknown) => {
                  console.warn("[KaraokeOverlay] reconnect resume blocked:", err);
                });
              }
            }, 100);
          }

          // Append new data to accumulation buffer
          const newBuf = new Uint8Array(buf.byteLength + value.byteLength);
          newBuf.set(buf, 0);
          newBuf.set(value, buf.byteLength);
          buf = newBuf;

          // Extract complete framed messages: [4-byte length][payload]
          while (buf.byteLength >= 4) {
            const payloadLen = new DataView(buf.buffer, buf.byteOffset, 4).getUint32(0);
            if (buf.byteLength < 4 + payloadLen) break; // wait for more data

            const segment = buf.slice(4, 4 + payloadLen);
            buf = buf.slice(4 + payloadLen);

            appendToSourceBuffer(
              segment.buffer.slice(segment.byteOffset, segment.byteOffset + segment.byteLength),
            );
          }
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        console.error("[KaraokeOverlay] Video stream error:", err);
      }
    })();

    // Track when video actually starts playing — hides the loading overlay
    const handlePlaying = (): void => {
      if (!destroyedRef.current) {
        videoHasPlayedRef.current = true;
        if (startupSyncInFlightRef.current) {
          startupSyncInFlightRef.current = false;
          startupSyncPendingRef.current = false;
          startupSyncCooldownUntilRef.current = Date.now() + 2500;
        }
        setIsVideoPlaying(true);
        setIsSyncing(false);
      }
    };
    video.addEventListener("playing", handlePlaying);

    // Stall recovery: if video is stuck waiting for data, try to unstick it
    const handleWaiting = (): void => {
      if (destroyedRef.current) return;
      if (!video || video.buffered.length === 0) return;

      const bufferedEnd = video.buffered.end(video.buffered.length - 1);
      // If we have data ahead of current position but video is stalled, nudge it
      if (bufferedEnd - video.currentTime > 0.5) {
        video.currentTime = video.currentTime + 0.1;
      }
    };
    video.addEventListener("waiting", handleWaiting);

    // Auto-play poller: once buffered data is available, seek to sync position
    // (if late join), then play. Seek happens BEFORE play so the user never
    // sees playback at position 0 followed by a jarring jump.
    const pollId = window.setInterval(() => {
      if (destroyedRef.current || !video || video.buffered.length === 0) return;
      // Don't auto-play while overlay is hidden — user must click the
      // now-playing circle to open the overlay first.
      if (!isVisibleRef.current) return;

      if (video.paused && !video.seeking) {
        if (startupSyncPendingRef.current) {
          const syncResult = handleSyncRef.current();
          if (syncResult === "noop") {
            lateJoinAppliedRef.current = true;
            void video.play().catch((err: unknown) => {
              console.warn("[KaraokeOverlay] startup resume blocked:", err);
            });
          }
          return;
        }

        // If playhead is before the first buffered range (can happen if segments
        // start mid-stream from prefetch), seek to the buffered start so playback
        // can actually begin.
        const bufStart = video.buffered.start(0);
        if (video.currentTime < bufStart - 0.5) {
          video.currentTime = bufStart;
        }

        if (!lateJoinAppliedRef.current) {
          // Mid-stream join: sync to live position via handleSync
          const startedAt = videoStartedAtMsRef.current;
          const elapsed = startedAt ? (Date.now() - startedAt) / 1000 : 0;
          if (elapsed > SYNC_DRIFT_THRESHOLD_S) {
            startupSyncPendingRef.current = true;
            const syncResult = handleSyncRef.current();
            if (syncResult === "noop") {
              startupSyncPendingRef.current = false;
              lateJoinAppliedRef.current = true;
            }
            return;
          }
          const seekStarted = attemptLateJoinSeek(video);
          if (seekStarted) return; // wait for seek to complete
        }

        // No sync needed or already synced — just play
        video.play().catch((err: unknown) => {
          console.warn("[KaraokeOverlay] auto-play blocked:", err);
        });
      }
    }, AUTO_PLAY_POLL_MS);

    // Cleanup
    return () => {
      destroyedRef.current = true;
      pendingSegmentsRef.current = [];
      startupSyncInFlightRef.current = false;
      startupSyncPendingRef.current = false;
      setIsSyncing(false);
      setIsVideoPlaying(false);
      abortController.abort();

      window.clearInterval(pollId);
      if (reconnectSyncTimerRef.current !== null) {
        clearTimeout(reconnectSyncTimerRef.current);
        reconnectSyncTimerRef.current = null;
      }
      video.removeEventListener("playing", handlePlaying);
      video.removeEventListener("waiting", handleWaiting);

      sourceBufferRef.current = null;

      if (ms.readyState === "open") {
        try {
          ms.endOfStream();
        } catch {
          // May throw if no source buffers were ever added
        }
      }
      mediaSourceRef.current = null;

      if (url) {
        URL.revokeObjectURL(url);
      }
      objectUrlRef.current = null;

      video.pause();
      video.removeAttribute("src");
      video.load();
    };
  }, [
    videoReady,
    videoCodecs,
    videoStartedAtMs,
    appendToSourceBuffer,
    drainPendingQueue,
    attemptLateJoinSeek,
  ]); // videoStartedAtMs forces re-run on session change; attemptLateJoinSeek is stable (no deps)

  useEffect(() => {
    if (!isVisible || !videoReady || isVideoPlaying) return;

    const video = videoRef.current;
    const startedAt = videoStartedAtMsRef.current;
    if (!video || !startedAt || video.buffered.length === 0) return;
    if (lateJoinAppliedRef.current || startupSyncInFlightRef.current) return;

    const elapsed = (Date.now() - startedAt) / 1000;
    if (elapsed <= SYNC_DRIFT_THRESHOLD_S) return;

    startupSyncPendingRef.current = true;
    handleSyncRef.current();
  }, [isVideoPlaying, isVisible, videoReady]);

  // PiP support
  useEffect(() => {
    if (!pictureInPictureRef) return;

    pictureInPictureRef.current = async () => {
      const video = videoRef.current;
      if (!video) return;

      if (typeof video.requestPictureInPicture === "function") {
        await video.requestPictureInPicture();
        return;
      }

      const safariVideo = video as HTMLVideoElement & {
        webkitSupportsPresentationMode?: (mode: string) => boolean;
        webkitSetPresentationMode?: (mode: string) => void;
      };

      if (
        typeof safariVideo.webkitSupportsPresentationMode === "function" &&
        safariVideo.webkitSupportsPresentationMode("picture-in-picture") &&
        typeof safariVideo.webkitSetPresentationMode === "function"
      ) {
        safariVideo.webkitSetPresentationMode("picture-in-picture");
      }
    };

    return () => {
      pictureInPictureRef.current = null;
    };
  }, [pictureInPictureRef]);

  const handleFullscreen = useCallback((): void => {
    const video = videoRef.current;
    if (!video) return;

    const fullscreenVideo = video as HTMLVideoElement & {
      webkitEnterFullscreen?: () => void;
      webkitSupportsFullscreen?: boolean;
      webkitSetPresentationMode?: (mode: "fullscreen" | "inline" | "picture-in-picture") => void;
      webkitSupportsPresentationMode?: (mode: string) => boolean;
    };

    if (typeof video.requestFullscreen === "function") {
      void video.requestFullscreen();
      return;
    }

    if (
      typeof fullscreenVideo.webkitSetPresentationMode === "function" &&
      typeof fullscreenVideo.webkitSupportsPresentationMode === "function" &&
      fullscreenVideo.webkitSupportsPresentationMode("fullscreen")
    ) {
      fullscreenVideo.webkitSetPresentationMode("fullscreen");
      return;
    }

    if (
      fullscreenVideo.webkitSupportsFullscreen &&
      typeof fullscreenVideo.webkitEnterFullscreen === "function"
    ) {
      fullscreenVideo.webkitEnterFullscreen();
    }
  }, []);

  const handleMuteToggle = useCallback((): void => {
    onVideoMuteToggle();
  }, [onVideoMuteToggle]);

  const handlePip = useCallback((): void => {
    void pictureInPictureRef?.current?.();
  }, [pictureInPictureRef]);

  /** Manual sync: seek to expected position based on videoStartedAtMs. */
  const handleSync = useCallback((): "started" | "waiting" | "noop" => {
    const video = videoRef.current;
    const startedAt = videoStartedAtMsRef.current;
    if (!video || !startedAt) return "noop";
    if (video.buffered.length === 0) return "noop";

    const elapsed = (Date.now() - startedAt) / 1000;
    const drift = elapsed - video.currentTime;
    if (Math.abs(drift) <= SYNC_DRIFT_THRESHOLD_S) {
      if (startupSyncPendingRef.current) {
        startupSyncPendingRef.current = false;
        lateJoinAppliedRef.current = true;
      }
      setIsSyncing(false);
      return "noop";
    }

    const bufferedEnd = video.buffered.end(video.buffered.length - 1);
    const bufferedStart = video.buffered.start(0);
    const bufferedDuration = bufferedEnd - bufferedStart;

    // During startup sync, don't compare against elapsed (which keeps growing
    // while slow machines are still appending replay segments).  Instead, just
    // check that enough data has been buffered for smooth playback after seek.
    if (startupSyncPendingRef.current && bufferedDuration < STARTUP_SYNC_MIN_BUFFER_S) {
      setIsSyncing(false);
      return "waiting";
    }

    // Leave headroom during startup so the seek doesn't land at the buffer
    // edge (which would stall immediately and trigger a reconnect double-sync).
    const seekMargin = startupSyncPendingRef.current
      ? Math.min(STARTUP_SYNC_MIN_BUFFER_S, bufferedDuration / 2)
      : SYNC_SEEK_MARGIN_S;
    const target = Math.min(elapsed, bufferedEnd - seekMargin);
    if (target <= 0) {
      setIsSyncing(false);
      return "noop";
    }

    if (startupSyncPendingRef.current) {
      startupSyncPendingRef.current = false;
      startupSyncInFlightRef.current = true;
      lateJoinAppliedRef.current = true;
    }

    setIsSyncing(true);
    const wasMuted = video.muted;
    video.muted = true;
    video.currentTime = target;
    video.addEventListener(
      "playing",
      function onPlaying() {
        if (!destroyedRef.current) {
          video.muted = wasMuted;
          setIsSyncing(false);
        }
      },
      { once: true },
    );
    void video.play().catch((error: unknown) => {
      console.warn("[KaraokeOverlay] Sync playback blocked:", error);
    });
    return "started";
  }, []);
  handleSyncRef.current = handleSync;

  return (
    // Backdrop — CSS-hidden when not visible so MSE and audio mute stay alive
    <div
      className={`fixed inset-0 z-40 flex items-center justify-center bg-black/70 backdrop-blur-sm pb-(--spacing-bar-height)${isVisible ? "" : " hidden"}`}
    >
      {/* Panel: 80% width, 16:9 ratio */}
      <div className="group relative w-[80vw] max-w-5xl rounded-xl overflow-hidden shadow-2xl bg-black aspect-video">
        {/* Top-right controls — visible on hover */}
        <div className="absolute top-3 right-3 z-20 flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity duration-200">
          {/* PiP button */}
          <button
            type="button"
            onClick={handlePip}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80 transition-colors"
            aria-label="Picture in picture"
          >
            <PictureInPicture2 size={14} />
          </button>

          {/* Fullscreen button */}
          <button
            type="button"
            onClick={handleFullscreen}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80 transition-colors"
            aria-label="Enter fullscreen"
          >
            <Maximize2 size={14} />
          </button>

          {/* Close button */}
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80 transition-colors"
            aria-label="Close video"
          >
            <X size={16} />
          </button>
        </div>

        {/* Loading overlay — shown until video is actually playing.
            "Preparing video..." while server is prebuffering,
            "Syncing..." while client is seeking to the live position (late join). */}
        {(!isVideoPlaying || isSyncing) && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-black">
            {song?.thumbnail_url && (
              <img
                src={song.thumbnail_url}
                alt=""
                aria-hidden
                className="absolute inset-0 h-full w-full object-cover opacity-20 blur-2xl scale-110 pointer-events-none"
              />
            )}
            <div className="relative flex flex-col items-center gap-3">
              <div className="h-8 w-8 animate-spin rounded-full border-2 border-purple-400 border-t-transparent" />
              <p className="text-sm font-medium text-white/80">
                {isSyncing ? "Syncing..." : "Preparing video..."}
              </p>
              {song && (
                <p className="max-w-xs truncate text-xs text-white/40 text-center">{song.title}</p>
              )}
            </div>
          </div>
        )}

        {/* Video element */}
        <video
          ref={videoRef}
          className="h-full w-full object-contain"
          playsInline
          onError={(e) => {
            if (!destroyedRef.current) {
              const code = e.currentTarget.error?.code ?? 0;
              const msg = e.currentTarget.error?.message ?? "unknown";
              console.error("[KaraokeOverlay] Video element error:", code, msg);
            }
          }}
        >
          <track kind="captions" />
        </video>

        {/* Bottom controls — visible on hover */}
        {videoReady && (
          <div className="absolute bottom-3 left-3 z-20 flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity duration-200">
            <button
              type="button"
              onClick={handleSync}
              disabled={!videoReady}
              className="flex h-8 items-center justify-center rounded-full bg-purple-500 px-3 text-xs font-bold tracking-[0.8px] text-white transition-colors hover:bg-purple-400 disabled:cursor-not-allowed disabled:opacity-40"
              aria-label="Sync to live karaoke position"
            >
              SYNC
            </button>
            <button
              type="button"
              onClick={handleMuteToggle}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80 transition-colors"
              aria-label={videoMuted ? "Unmute video" : "Mute video"}
            >
              {videoMuted || videoVolume === 0 ? <VolumeX size={14} /> : <Volume2 size={14} />}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={videoMuted ? 0 : videoVolume}
              onChange={(e) => {
                const v = Number.parseFloat(e.target.value);
                onVideoVolumeChange(v);
              }}
              className="w-20 accent-purple-400 cursor-pointer"
              aria-label="Video volume"
            />
          </div>
        )}
      </div>
    </div>
  );
}
