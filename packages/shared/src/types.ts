import type { VoiceTemplate } from "./voice-templates.js";

export interface Track {
  id: string;
  title: string;
  artist: string;
  album?: string;
  duration: number; // seconds
  url: string;
  coverUrl?: string;
}

export interface Playlist {
  id: string;
  name: string;
  tracks: Track[];
  createdAt: Date;
}

export type PlayerState = "idle" | "playing" | "paused" | "loading" | "error";

export interface PlayerStatus {
  state: PlayerState;
  currentTrack: Track | null;
  currentTime: number; // seconds
  duration: number; // seconds
  volume: number; // 0-1
  isMuted: boolean;
}

export interface User {
  slack_id: string;
  display_name: string;
  avatar_url: string | null;
  email: string | null;
  is_admin: boolean;
  points: number;
  streak_days: number;
  last_active_date: string | null;
  created_at: string;
}

export interface Session {
  id: string;
  user_id: string;
  expires_at: string;
  created_at: string;
}

export interface AuthUser {
  slack_id: string;
  display_name: string;
  avatar_url: string | null;
  email: string | null;
  is_admin: boolean;
  is_demo: boolean;
  demo_mode_enabled: boolean;
  avatar_style: string | null;
  avatar_seed: string | null;
}

/** User data returned by admin user list endpoint */
export type AdminUserRow = AuthUser;

export interface Song {
  id: number;
  youtube_url: string;
  youtube_id: string;
  title: string;
  thumbnail_url: string | null;
  added_by: string;
  date: string;
  status: string;
  genre: string | null;
  duration_seconds: number | null;
  mc_introduction: string | null;
  created_at: string;
}

export interface SongPreview {
  youtube_id: string;
  title: string;
  thumbnail_url: string;
  embeddable: boolean | null;
  duration_seconds: number | null;
}

export interface YouTubeSearchResult {
  youtube_id: string;
  youtube_url: string;
  title: string;
  thumbnail_url: string;
  channel: string;
  duration_seconds: number | null;
}

export interface RecentAddition {
  title: string;
  thumbnail_url: string | null;
  added_by: string;
  created_at: string;
}

export interface TodayCount {
  count: number;
  limit: number;
}

export interface PlaylistImportResult {
  total_candidates: number;
  imported_count: number;
  skipped_unavailable_count: number;
  skipped_existing_count: number;
  skipped_failed_count: number;
}

export interface UserPlaylist {
  id: number;
  user_id: string;
  name: string;
  cover_song_youtube_id: string | null;
  cover_thumbnail_url: string | null;
  song_count: number;
  created_at: string;
  updated_at: string;
}

export interface UserPlaylistSong {
  id: number;
  playlist_id: number;
  youtube_id: string;
  youtube_url: string;
  title: string;
  thumbnail_url: string | null;
  added_at: string;
}

export interface UserPlaylistImportSummary {
  total_candidates: number;
  imported_count: number;
  skipped_unavailable_count: number;
  skipped_duplicate_count: number;
  skipped_failed_count: number;
}

export type VoteFilter = "hot" | "rising" | "new" | "all";

export interface SongWithVotes {
  id: number;
  youtube_id: string;
  title: string;
  thumbnail_url: string | null;
  added_by: string;
  added_by_name: string;
  date: string;
  status: string;
  created_at: string;
  vote_count: number;
  user_voted: boolean;
  user_downvoted: boolean;
  is_own_song: boolean;
  user_flagged: boolean;
}

export interface VoteToggleResult {
  voted: boolean;
  vote_type: 1 | -1;
  vote_count: number;
}

export interface ReactionGroup {
  emoji: string;
  count: number;
  user_ids: string[];
}

export interface ReactionToggleResult {
  reacted: boolean;
  reactions: ReactionGroup[];
}

export interface ReactionsUpdatedPayload {
  song_id: number;
  reactions: ReactionGroup[];
  changed: {
    emoji: string;
    user_id: string;
    user_name: string;
    action: "added" | "removed";
  };
}

export interface MyVotesToday {
  count: number;
}

export interface PlaylistSong {
  id: number;
  rank: number;
  youtube_id: string;
  title: string;
  thumbnail_url: string | null;
  added_by: string;
  added_by_name: string;
  vote_count: number;
  created_at: string;
  duration_seconds: number | null;
  played: boolean;
  user_flagged: boolean;
  user_voted: boolean;
  user_downvoted: boolean;
  reactions: ReactionGroup[];
}

export interface PlaylistResponse {
  songs: PlaylistSong[];
  is_fallback: boolean;
  fallback_date: string | null;
  is_custom_order: boolean;
  muted_youtube_ids: string[];
}

export interface NowPlaying {
  id: number;
  youtube_id: string;
  title: string;
  thumbnail_url: string | null;
  added_by_name: string;
  vote_count: number;
  duration_seconds: number | null;
  /** Unix timestamp (ms) when playback becomes audible to clients. */
  started_at_ms?: number | null;
  /** Active audio stream identifier for native playback reconnects. */
  audio_stream_id?: string | null;
  /** Active audio stream format. */
  audio_format?: AudioStreamFormat | null;
  /** MIME type for the active audio stream. */
  audio_mime_type?: string | null;
  /** Elapsed playback position (seconds) when stream is paused. */
  paused_at_seconds?: number | null;
  stream_state?: "processing" | "ready" | "paused";
  /** Server's Date.now() at response time — lets clients correct for clock skew on page load. */
  server_now_ms?: number;
  /** Whether karaoke mode is active — seeded from HTTP so clients don't wait for socket. */
  karaoke_active?: boolean;
  /** Whether the current karaoke video pipeline is already ready for playback. */
  karaoke_video_ready?: boolean;
  /** Shared karaoke session anchor (ms) for opening mid-stream near the current buffered point. */
  karaoke_video_started_at_ms?: number | null;
  /** Karaoke HLS session identifier so clients can finish buffered playback during transitions. */
  karaoke_video_session_id?: string | null;
}

export interface PublicUpNext {
  id: number;
  youtube_id: string;
  title: string;
  thumbnail_url: string | null;
  added_by_name: string;
  vote_count: number;
  duration_seconds: number | null;
}

export interface AudioStreamInfo {
  youtubeId: string;
  title: string;
  thumbnailUrl: string | null;
  durationSeconds: number | null;
  streamId: string;
  format: AudioStreamFormat;
  mimeType: string;
  /** Unix timestamp (ms) when playback becomes audible to clients. Null before startup buffering completes. */
  startedAt: number | null;
  /** Server's Date.now() at emit time — lets clients correct for clock skew. */
  serverNow?: number;
}

export type AudioStreamFormat = "aac" | "mp3";

export interface VideoReadyPayload {
  startedAt: number;
  seekOffset: number;
  sessionId: string;
  /** MSE codec string for addSourceBuffer(), e.g. 'video/mp4; codecs="avc1.640028, mp4a.40.2"' */
  codecs: string;
}

export interface AudioSeekedPayload {
  youtubeId: string;
  seekSeconds: number;
  startedAtMs: number;
  version: number;
  streamId?: string;
  format?: AudioStreamFormat;
  mimeType?: string;
  pausedAtSeconds?: number;
  /** Server's Date.now() at emit time — lets clients correct for clock skew. */
  serverNow?: number;
}

export interface DashboardStats {
  songs_today: number;
  total_votes: number;
  user_songs_today: number;
  user_song_limit: number;
  active_users: number;
  queue_length: number;
  user_streak_days: number;
  replay_count: number;
}

export interface FlagResult {
  flag_count: number;
  suspended: boolean;
}

export interface UnflagResult {
  flag_count: number;
}

export interface MuteSongResult {
  youtube_id: string;
}

export interface AliasUpdateResult {
  alias_name: string | null;
  display_name: string;
  avatar_style: string | null;
  avatar_seed: string | null;
}

export interface FlagCount {
  count: number;
}

export interface BlacklistedSong {
  youtube_id: string;
  title: string;
  blocked_by: string;
  blocked_by_name: string;
  blocked_at: string;
  reason: string | null;
}

export interface BlockedGenre {
  genre: string;
  blocked_by: string;
  blocked_at: string;
}

export interface BlockSongResult {
  youtube_id: string;
  title: string;
  blocked_by: string;
  blocked_at: string;
  reason: string | null;
}

export interface FlaggedSong {
  id: number;
  youtube_id: string;
  title: string;
  thumbnail_url: string | null;
  added_by: string;
  added_by_name: string;
  flag_count: number;
  flag_reasons: string; // comma-separated non-null reasons
  created_at: string;
  status: string;
}

export interface ResolveFlaggedResult {
  song_id: number;
  action: "remove" | "reinstate";
}

export interface FlagDetail {
  user_id: string;
  display_name: string;
  avatar_url: string | null;
  reason: string | null;
  created_at: string;
}

export interface BulkResolveResult {
  resolved: number;
  failed: number;
}

export interface GenreBlockResult {
  blocked_genres: BlockedGenre[];
}

export interface RankedSong {
  id: number;
  youtube_id: string;
  title: string;
  thumbnail_url: string | null;
  added_by: string;
  date: string;
  status: string;
  created_at: string;
  vote_count: number;
  played: number;
  rank: number;
}

export interface LeaderboardEntry {
  slack_id: string;
  display_name: string;
  avatar_url: string | null;
  points: number;
  rank: number;
  streak_days: number;
}

export type LeaderboardPeriod = "week" | "month" | "all";

export interface LeaderboardRanking {
  rank: number;
  slack_id: string;
  display_name: string;
  avatar_url: string | null;
  avatar_style: string | null;
  avatar_seed: string | null;
  points: number;
  streak_days: number;
  latest_achievement: AchievementType | null;
}

export interface LeaderboardAchievementCard {
  type: AchievementType;
  name: string;
  description: string;
  icon: string;
  color: string;
  icon_bg: string;
  latest_user: {
    display_name: string;
    avatar_url: string | null;
    earned_at: string;
  } | null;
}

export type PointEventReason =
  | "song_submitted"
  | "vote_received"
  | "vote_removed"
  | "song_played"
  | "song_suspended_clawback";

export interface PointEvent {
  id: number;
  user_id: string;
  delta: number;
  reason: PointEventReason;
  ref_id: string | null;
  created_at: string;
}

export type AchievementType =
  | "early_bird"
  | "genre_master"
  | "streak_keeper"
  | "crowd_pleaser"
  | "comeback_kid"
  | "hot_streak"
  | "dj_of_week";

export interface Achievement {
  id: number;
  user_id: string;
  type: AchievementType;
  earned_at: string;
}

export interface AchievementCount {
  type: AchievementType;
  count: number;
  last_earned_at: string;
}

export interface Skip {
  song_id: number;
  user_id: string;
  iso_week: string;
  created_at: string;
}

export interface SkipStatus {
  used: boolean;
  iso_week: string;
  skip_song_id?: number;
  /** Whether the lucky skip feature is enabled by admin. */
  feature_enabled: boolean;
}

export interface FeatureFlag {
  key: string;
  enabled: boolean;
  label: string;
  description: string;
}

/** Union of all known feature flag keys. Extend as new flags are added. */
export type FeatureFlagKey = "lucky_skip" | "demo_mode";

export interface SkipUseResult {
  success: true;
  skips_remaining: number;
}

export interface ListenerInfo {
  slack_id: string;
  display_name: string;
  avatar_url: string | null;
  avatar_style?: string | null;
  avatar_seed?: string | null;
}

export const SocketEvent = {
  QUEUE_UPDATED: "queue:updated",
  SONG_ADDED: "song:added",
  SONG_REMOVED: "song:removed",
  NOWPLAYING_CHANGED: "nowplaying:changed",
  LEADERBOARD_UPDATED: "leaderboard:updated",
  QUEUE_RESET: "queue:reset",
  AUDIO_READY: "audio:ready",
  AUDIO_PAUSED: "audio:paused",
  AUDIO_SEEKED: "audio:seeked",
  AUDIO_FINISHED: "audio:finished",
  AUDIO_ERROR: "audio:error",
  FLAGGED_UPDATED: "flagged:updated",
  BLACKLIST_UPDATED: "blacklist:updated",
  USERS_UPDATED: "users:updated",
  LISTENER_JOIN: "listener:join",
  LISTENER_LEAVE: "listener:leave",
  LISTENER_REQUEST: "listener:request",
  LISTENERS_UPDATED: "listeners:updated",
  BINARY_UPDATE_PROGRESS: "binary:update:progress",
  COOKIES_EXPIRED: "cookies:expired",
  FEATURE_REQUESTS_UPDATED: "feature_requests:updated",
  VOICE_ANNOUNCEMENT: "voice:announcement",
  VOICE_BOT_STATUS: "voice:bot:status",
  VOICE_BOT_VOLUME: "voice:bot:volume",
  VOICE_BOT_DISABLED: "voice:bot:disabled",
  REACTIONS_UPDATED: "reactions:updated",
  KARAOKE_ENABLED: "karaoke:enabled",
  KARAOKE_DISABLED: "karaoke:disabled",
  VIDEO_READY: "video:ready",
} as const;

export type SocketEventName = (typeof SocketEvent)[keyof typeof SocketEvent];

export type SocketEventMap = {
  [SocketEvent.QUEUE_UPDATED]: (songs: RankedSong[]) => void;
  [SocketEvent.SONG_ADDED]: (song: Song) => void;
  [SocketEvent.SONG_REMOVED]: (payload: { songId: string; reason: string }) => void;
  [SocketEvent.NOWPLAYING_CHANGED]: (song: RankedSong | null) => void;
  [SocketEvent.LEADERBOARD_UPDATED]: (entries: LeaderboardEntry[]) => void;
  [SocketEvent.QUEUE_RESET]: (payload: { date: string }) => void;
  [SocketEvent.AUDIO_READY]: (info: AudioStreamInfo) => void;
  [SocketEvent.AUDIO_PAUSED]: (payload: { youtubeId: string; pausedAtSeconds: number }) => void;
  [SocketEvent.AUDIO_SEEKED]: (payload: AudioSeekedPayload) => void;
  [SocketEvent.AUDIO_FINISHED]: () => void;
  [SocketEvent.AUDIO_ERROR]: (payload: { message: string }) => void;
  [SocketEvent.FLAGGED_UPDATED]: () => void;
  [SocketEvent.BLACKLIST_UPDATED]: () => void;
  [SocketEvent.USERS_UPDATED]: () => void;
  [SocketEvent.LISTENER_JOIN]: (info: ListenerInfo) => void;
  [SocketEvent.LISTENER_LEAVE]: () => void;
  [SocketEvent.LISTENERS_UPDATED]: (listeners: ListenerInfo[]) => void;
  [SocketEvent.BINARY_UPDATE_PROGRESS]: (payload: BinaryUpdateProgress) => void;
  [SocketEvent.COOKIES_EXPIRED]: () => void;
  [SocketEvent.FEATURE_REQUESTS_UPDATED]: (requests: FeatureRequest[]) => void;
  [SocketEvent.VOICE_ANNOUNCEMENT]: (announcement: VoiceAnnouncement) => void;
  [SocketEvent.VOICE_BOT_STATUS]: (status: VoiceBotStatus) => void;
  [SocketEvent.VOICE_BOT_VOLUME]: (payload: { volume: number }) => void;
  [SocketEvent.VOICE_BOT_DISABLED]: () => void;
  [SocketEvent.REACTIONS_UPDATED]: (payload: ReactionsUpdatedPayload) => void;
  [SocketEvent.KARAOKE_ENABLED]: () => void;
  [SocketEvent.KARAOKE_DISABLED]: () => void;
  [SocketEvent.VIDEO_READY]: (payload: VideoReadyPayload) => void;
};

export interface HistoryDate {
  date: string; // YYYY-MM-DD
  song_count: number;
  top_song_title: string | null;
}

export interface HistorySong {
  rank: number;
  youtube_id: string;
  title: string;
  thumbnail_url: string | null;
  added_by_name: string;
  vote_count: number;
}

export interface HistorySnapshot {
  date: string;
  songs: HistorySong[];
}

export type GuidedDemoFlowId =
  typeof import("./constants.js").GUIDED_DEMO_FLOWS[keyof typeof import("./constants.js").GUIDED_DEMO_FLOWS];

export interface AppSettings {
  daily_song_limit: number;
  flag_threshold: number;
  max_song_duration: number; // seconds, 0 = unlimited
}

export interface PlaybackWindow {
  id: number;
  start_time: string; // "HH:MM" 24h
  end_time: string; // "HH:MM" 24h
  sort_order: number;
}

export interface PlaybackScheduleConfig {
  enabled: boolean;
  timezone: string;
  finish_current_song: boolean;
  windows: PlaybackWindow[];
}

export interface BinaryInfo {
  name: "yt-dlp" | "ffmpeg";
  version: string | null;
  path: string;
  error?: string;
}

export interface BinaryStatusResponse {
  ytDlp: BinaryInfo;
  ffmpeg: BinaryInfo;
}

export interface BinaryUpdateInfo {
  name: "yt-dlp" | "ffmpeg";
  current: string | null;
  latest: string | null;
  updateAvailable: boolean;
  error?: string;
}

export interface BinaryUpdateCheckResponse {
  ytDlp: BinaryUpdateInfo;
  ffmpeg: BinaryUpdateInfo;
}

export interface BinaryUpdateResult {
  binary: "yt-dlp" | "ffmpeg";
  oldVersion: string | null;
  newVersion: string;
}

export type BinaryUpdateStep =
  | "stopping"
  | "downloading"
  | "extracting"
  | "verifying"
  | "done"
  | "error";

export interface BinaryUpdateProgress {
  binary: "yt-dlp" | "ffmpeg";
  step: BinaryUpdateStep;
  error?: string;
  detail?: string;
  oldVersion?: string | null;
  newVersion?: string;
}

export interface BinaryAutoUpdateConfig {
  enabled: boolean;
  time: string; // "HH:MM" 24h format
}

export type CookieStatus = "none" | "active" | "expired";

export interface CookieStatusResponse {
  status: CookieStatus;
  uploadedAt: string | null;
  lastValidatedAt: string | null;
  expiresAt: string | null;
}

export interface VoiceBotStatus {
  enabled: boolean;
  volume: number;
  templates: VoiceTemplate[];
  stats: {
    announcementsToday: number;
    lastPlayedAt: string | null;
    lastAnnouncementText: string | null;
  };
}

export interface VoiceAnnouncement {
  audioData: string; // base64 MP3
  duration: number;
  songTitle: string;
  addedBy: string;
  templateId: string;
  introductionText: string | null;
}

export type FeatureRequestStatus = "open" | "in_progress" | "done" | "declined";

export interface FeatureRequest {
  id: number;
  title: string;
  description: string;
  submitted_by: string;
  submitter_name: string;
  submitter_avatar: string | null;
  status: FeatureRequestStatus;
  vote_count: number;
  user_voted: boolean;
  is_own: boolean;
  created_at: string;
  updated_at: string;
}
