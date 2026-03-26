import type { RankedSong } from "@music-player/shared";
import { getStreamStartedAt } from "./audio-clients.js";
import { extractWithRetry } from "./audio-extraction.js";
import db from "./db.js";
import { getAppState } from "./slack-notify.js";
import { todayHCM } from "./time.js";

export interface PrefetchedSource {
  youtubeId: string;
  sourceUrl: string;
  fetchedAtMs: number;
}

export interface PrefetchState {
  getActiveSession: () => { requestId: number; youtubeId: string } | null;
  getPrefetchedAutoAdvanceSource: () => PrefetchedSource | null;
  setPrefetchedAutoAdvanceSource: (source: PrefetchedSource | null) => void;
  getPrefetchGeneration: () => number;
  incrementPrefetchGeneration: () => void;
  getNextAutoAdvanceCandidateYoutubeId: () => string | null;
  setNextAutoAdvanceCandidateYoutubeId: (id: string | null) => void;
  hasFreshPrefetchedSource: (youtubeId: string) => boolean;
}

export function getNextCandidateYoutubeId(
  rankedSongs: RankedSong[],
  currentYoutubeId: string,
): string | null {
  const nowPlayingRaw = getAppState("now_playing_id");
  const nowPlayingId = nowPlayingRaw ? Number.parseInt(nowPlayingRaw, 10) : null;

  for (const song of rankedSongs) {
    if (song.youtube_id === currentYoutubeId) continue;
    if (nowPlayingId !== null && !Number.isNaN(nowPlayingId) && song.id === nowPlayingId) continue;
    return song.youtube_id;
  }

  return null;
}

export function handleQueueOrderChanged(rankedSongs: RankedSong[], state: PrefetchState): void {
  const activeSession = state.getActiveSession();
  if (!activeSession) {
    return;
  }

  const previousCandidateYoutubeId = state.getNextAutoAdvanceCandidateYoutubeId();
  const candidateYoutubeId = getNextCandidateYoutubeId(rankedSongs, activeSession.youtubeId);
  state.setNextAutoAdvanceCandidateYoutubeId(candidateYoutubeId);

  if (!candidateYoutubeId) {
    state.incrementPrefetchGeneration();
    state.setPrefetchedAutoAdvanceSource(null);
    console.log("[prefetch] Candidate cleared (no next song)");
    return;
  }

  if (candidateYoutubeId === previousCandidateYoutubeId) {
    console.log(`[prefetch] Candidate unchanged (${candidateYoutubeId}); skip refetch`);
    return;
  }

  if (state.hasFreshPrefetchedSource(candidateYoutubeId)) {
    console.log(`[prefetch] Candidate changed to ${candidateYoutubeId}; cached source still fresh`);
    return;
  }

  if (getStreamStartedAt() === null) {
    console.log(`[prefetch] Candidate updated to ${candidateYoutubeId}; waiting for stream ready`);
    return;
  }

  state.incrementPrefetchGeneration();
  state.setPrefetchedAutoAdvanceSource(null);
  void prefetchAutoAdvanceSource(
    candidateYoutubeId,
    activeSession.youtubeId,
    activeSession.requestId,
    state,
  );
}

export async function refreshAutoAdvancePrefetchFromDb(
  currentYoutubeId: string,
  requestId: number,
  state: PrefetchState,
): Promise<void> {
  const today = todayHCM();
  const ranked = db
    .prepare(
      `SELECT s.id, s.youtube_id, s.title, s.thumbnail_url, s.added_by, s.date, s.status, s.created_at,
            COUNT(DISTINCT v.user_id) AS vote_count, s.played, s.sort_position
       FROM songs s
       LEFT JOIN votes v ON v.song_id = s.id
       WHERE s.date = ?1 AND s.status = 'active'
       GROUP BY s.id
       ORDER BY CASE WHEN s.sort_position IS NOT NULL THEN 0 ELSE 1 END ASC,
                CASE WHEN s.sort_position IS NOT NULL THEN s.sort_position ELSE 999999 END ASC,
                vote_count DESC, s.played ASC, s.created_at ASC`,
    )
    .all(today) as Omit<RankedSong, "rank">[];

  const rankedSongs = ranked.map((song, index) => ({ ...song, rank: index + 1 }));
  const candidateYoutubeId = getNextCandidateYoutubeId(rankedSongs, currentYoutubeId);
  state.setNextAutoAdvanceCandidateYoutubeId(candidateYoutubeId);

  if (!candidateYoutubeId) {
    state.incrementPrefetchGeneration();
    state.setPrefetchedAutoAdvanceSource(null);
    return;
  }

  if (state.hasFreshPrefetchedSource(candidateYoutubeId)) {
    return;
  }

  if (getStreamStartedAt() === null) {
    console.log(`[prefetch] Armed candidate ${candidateYoutubeId}; waiting for stream ready`);
    return;
  }

  state.incrementPrefetchGeneration();
  state.setPrefetchedAutoAdvanceSource(null);
  await prefetchAutoAdvanceSource(candidateYoutubeId, currentYoutubeId, requestId, state);
}

export async function prefetchAutoAdvanceSource(
  candidateYoutubeId: string,
  currentYoutubeId: string,
  requestId: number,
  state: PrefetchState,
): Promise<void> {
  const generation = state.getPrefetchGeneration();

  const activeSession = state.getActiveSession();
  if (
    !activeSession ||
    activeSession.requestId !== requestId ||
    activeSession.youtubeId !== currentYoutubeId
  ) {
    return;
  }

  try {
    console.log(`[prefetch] Fetch start for ${candidateYoutubeId}`);
    const { url } = await extractWithRetry(candidateYoutubeId);

    const currentSession = state.getActiveSession();
    if (
      generation !== state.getPrefetchGeneration() ||
      !currentSession ||
      currentSession.requestId !== requestId ||
      currentSession.youtubeId !== currentYoutubeId
    ) {
      return;
    }

    state.setPrefetchedAutoAdvanceSource({
      youtubeId: candidateYoutubeId,
      sourceUrl: url,
      fetchedAtMs: Date.now(),
    });
    console.log(`[prefetch] Fetch done for ${candidateYoutubeId}`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.log(`[stream] Prefetch skipped for auto-advance: ${message}`);
  }
}
