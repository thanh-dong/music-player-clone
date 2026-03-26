/**
 * Video pipeline prefetch for karaoke mode.
 *
 * While the current song is playing, starts the FULL pipeline (yt-dlp + FFmpeg)
 * for the next song and buffers fMP4 segments in memory. On song transition,
 * the buffered segments are pushed to clients immediately — giving instant playback
 * with zero yt-dlp + FFmpeg startup delay.
 *
 * The stdout reading loop runs for the entire pipeline lifetime. On consumption,
 * the parser callback switches from buffering to live-streaming to clients.
 */

import type { RankedSong } from "@music-player/shared";
import { VIDEO_PREBUFFER_SEGMENT_COUNT } from "@music-player/shared";
import { extractCodecsFromInitSegment } from "./fmp4-codec-detect.js";
import { Fmp4Parser } from "./fmp4-parser.js";
import { isKaraokeModeActive } from "./karaoke-state.js";
import { getAppState } from "./slack-notify.js";
import type { DirectStreamUrls, VideoCodecFamily, VideoPipeline } from "./video-pipeline.js";
import { createVideoPipeline, extractDirectStreamUrls } from "./video-pipeline.js";

interface PrefetchEntry {
  youtubeId: string;
  pipeline: VideoPipeline;
  parser: Fmp4Parser;
  /** Extracted CDN URLs — saved for creating a fresh pipeline if this one dies. */
  streams: DirectStreamUrls;
  codecFamily: VideoCodecFamily;
  initSegment: Uint8Array | null;
  segments: Uint8Array[];
  detectedCodecs: string | null;
  prebufferReady: boolean;
  /** True once FFmpeg has exited (video fully played through). Segments are stale. */
  pipelineExited: boolean;
  /** True once the sliding window has dropped segments — buffered data no longer starts at position 0. */
  segmentsEvicted: boolean;
  /** Set to true when consumed — parser callback should push to live handler. */
  consumed: boolean;
  /** Set by consumer to receive new segments after consumption. */
  liveHandler: ((type: "init" | "media", data: Uint8Array) => void) | null;
}

let prefetch: PrefetchEntry | null = null;
let candidateYoutubeId: string | null = null;
let currentPlayingYoutubeId: string | null = null;
let prefetchGeneration = 0;

function getNextCandidateFromRanked(rankedSongs: RankedSong[]): string | null {
  const nowPlayingRaw = getAppState("now_playing_id");
  const nowPlayingId = nowPlayingRaw ? Number.parseInt(nowPlayingRaw, 10) : null;

  for (const song of rankedSongs) {
    if (currentPlayingYoutubeId && song.youtube_id === currentPlayingYoutubeId) continue;
    if (nowPlayingId !== null && !Number.isNaN(nowPlayingId) && song.id === nowPlayingId) continue;
    return song.youtube_id;
  }
  return null;
}

function killPrefetch(): void {
  if (prefetch) {
    prefetch.pipeline.kill();
    prefetch.parser.reset();
    prefetch = null;
  }
}

async function runPrefetchPipeline(youtubeId: string, generation: number): Promise<void> {
  // Step 1: Extract CDN URLs (yt-dlp, ~3s) — saved for reuse even if pipeline dies
  let streams: DirectStreamUrls;
  let codecFamily: VideoCodecFamily;
  try {
    const videoPageUrl = `https://www.youtube.com/watch?v=${youtubeId}`;
    const result = await extractDirectStreamUrls(videoPageUrl);
    streams = result.streams;
    codecFamily = result.codecFamily;
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    console.log(`[video-prefetch] CDN URL extraction failed for ${youtubeId}: ${msg}`);
    return;
  }

  if (prefetchGeneration !== generation || !isKaraokeModeActive()) {
    console.log(`[video-prefetch] Stale after extraction for ${youtubeId}`);
    return;
  }

  // Step 2: Start FFmpeg with extracted URLs
  let pipeline: VideoPipeline;
  try {
    pipeline = await createVideoPipeline(youtubeId, { streams, codecFamily });
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    console.log(`[video-prefetch] Pipeline creation failed for ${youtubeId}: ${msg}`);
    return;
  }

  if (prefetchGeneration !== generation || !isKaraokeModeActive()) {
    console.log(`[video-prefetch] Stale after FFmpeg start for ${youtubeId}, killing`);
    pipeline.kill();
    return;
  }

  const parser = new Fmp4Parser();
  const entry: PrefetchEntry = {
    youtubeId,
    pipeline,
    parser,
    streams,
    codecFamily,
    initSegment: null,
    segments: [],
    detectedCodecs: null,
    prebufferReady: false,
    pipelineExited: false,
    segmentsEvicted: false,
    consumed: false,
    liveHandler: null,
  };

  // Parser callback: buffer locally, or forward to live handler after consumption
  parser.onSegment = (type, data) => {
    const uint8 = new Uint8Array(data);

    if (entry.consumed && entry.liveHandler) {
      // After consumption — forward directly to video-clients via the live handler
      entry.liveHandler(type, uint8);
      return;
    }

    // Buffering mode — sliding window keeps only the last N segments
    // to cap memory while keeping FFmpeg + CDN connection alive.
    if (type === "init") {
      entry.initSegment = uint8;
      entry.detectedCodecs = extractCodecsFromInitSegment(uint8);
      console.log(
        `[video-prefetch] Init segment buffered for ${youtubeId} (${uint8.byteLength} bytes)`,
      );
    } else {
      entry.segments.push(uint8);
      // Sliding window: drop oldest segment when over the limit
      while (entry.segments.length > VIDEO_PREBUFFER_SEGMENT_COUNT) {
        entry.segments.shift();
        entry.segmentsEvicted = true;
      }
      if (!entry.prebufferReady && entry.segments.length >= VIDEO_PREBUFFER_SEGMENT_COUNT) {
        entry.prebufferReady = true;
        console.log(
          `[video-prefetch] Prebuffer ready for ${youtubeId} (${entry.segments.length} segments)`,
        );
      }
    }
  };

  prefetch = entry;

  // Read FFmpeg stdout continuously. The sliding window in the parser callback
  // caps memory at ~3 segments (~10-20MB). FFmpeg and the CDN connection stay
  // alive — no pause/resume that would cause YouTube CDN timeout.
  try {
    for await (const chunk of pipeline.stdout) {
      // Stop if this prefetch was superseded or killed (but NOT if consumed — keep reading)
      if (prefetch !== entry && !entry.consumed) break;
      parser.push(chunk);
    }
  } catch (error) {
    if (prefetch === entry || entry.consumed) {
      console.error(`[video-prefetch] Stdout read error for ${youtubeId}:`, error);
    }
  }

  entry.pipelineExited = true;
  console.log(
    `[video-prefetch] Stdout reading complete for ${youtubeId} (pipeline exited, segments stale)`,
  );
}

/** Called after video:ready — start full pipeline for the next song. */
export function startVideoPrefetch(playingYoutubeId: string, rankedSongs: RankedSong[]): void {
  if (!isKaraokeModeActive()) return;

  currentPlayingYoutubeId = playingYoutubeId;
  const nextId = getNextCandidateFromRanked(rankedSongs);
  candidateYoutubeId = nextId;

  if (!nextId) {
    console.log("[video-prefetch] No next candidate to prefetch");
    return;
  }

  // Already prefetching for this song
  if (prefetch?.youtubeId === nextId) {
    console.log(`[video-prefetch] Already prefetching ${nextId}`);
    return;
  }

  // Kill existing prefetch if for a different song
  killPrefetch();

  prefetchGeneration += 1;
  console.log(`[video-prefetch] Starting full pipeline for ${nextId}`);
  void runPrefetchPipeline(nextId, prefetchGeneration);
}

/** Called when queue order changes (votes, song added/removed). */
export function handleVideoQueueOrderChanged(rankedSongs: RankedSong[]): void {
  if (!isKaraokeModeActive() || !currentPlayingYoutubeId) return;

  const nextId = getNextCandidateFromRanked(rankedSongs);

  if (nextId === candidateYoutubeId) return; // unchanged
  candidateYoutubeId = nextId;

  if (!nextId) {
    console.log("[video-prefetch] Candidate cleared, killing prefetch");
    killPrefetch();
    return;
  }

  // Already prefetching this song
  if (prefetch?.youtubeId === nextId) return;

  // Different song — restart prefetch
  killPrefetch();
  prefetchGeneration += 1;
  console.log(`[video-prefetch] Queue changed, starting prefetch for ${nextId}`);
  void runPrefetchPipeline(nextId, prefetchGeneration);
}

export type VideoPrefetchResult =
  | {
      type: "full";
      pipeline: VideoPipeline;
      initSegment: Uint8Array;
      segments: Uint8Array[];
      detectedCodecs: string;
      setLiveHandler: (handler: (type: "init" | "media", data: Uint8Array) => void) => void;
    }
  | {
      type: "urls";
      prefetchedStreams: { streams: DirectStreamUrls; codecFamily: VideoCodecFamily };
    };

/**
 * Consume the prefetched pipeline for a song.
 *
 * Returns:
 * - `{ type: "full" }` — pipeline still alive, instant playback with live continuation
 * - `{ type: "urls" }` — pipeline dead (video finished), but CDN URLs saved → skip yt-dlp (~3s faster)
 * - `null` — no prefetch available for this song
 */
export function consumeVideoPrefetch(youtubeId: string): VideoPrefetchResult | null {
  if (!prefetch || prefetch.youtubeId !== youtubeId) return null;

  // Pipeline dead or segments evicted by sliding window: buffered data doesn't start
  // at position 0, so a fresh FFmpeg from the beginning is needed.
  // Return just the CDN URLs so the caller can skip yt-dlp when creating a fresh pipeline.
  if (prefetch.pipelineExited || prefetch.segmentsEvicted) {
    const { streams, codecFamily } = prefetch;
    const reason = prefetch.pipelineExited
      ? "pipeline exited"
      : "segments evicted (stale position)";
    console.log(`[video-prefetch] ${reason} for ${youtubeId}, returning cached CDN URLs`);
    killPrefetch();
    return { type: "urls", prefetchedStreams: { streams, codecFamily } };
  }

  if (!prefetch.initSegment || !prefetch.detectedCodecs) return null;

  const initSegment = prefetch.initSegment;
  const detectedCodecs = prefetch.detectedCodecs;

  const entry = prefetch;
  prefetch = null;
  entry.consumed = true;

  console.log(
    `[video-prefetch] Consumed full prefetch for ${youtubeId} (${entry.segments.length} segments buffered)`,
  );

  return {
    type: "full",
    pipeline: entry.pipeline,
    initSegment,
    segments: entry.segments,
    detectedCodecs,
    setLiveHandler: (handler) => {
      entry.liveHandler = handler;
    },
  };
}

/** Reset all state (karaoke disabled, song stopped). */
export function resetVideoPrefetch(): void {
  killPrefetch();
  candidateYoutubeId = null;
  currentPlayingYoutubeId = null;
  prefetchGeneration += 1;
}
