import type { AchievementType } from "@music-player/shared";
import { DEMO_USER_IDS } from "@music-player/shared";

export interface DemoUser {
  slack_id: string;
  display_name: string;
  avatar_url: string;
  email: string;
  is_admin: number;
  points: number;
  streak_days: number;
}

export const DEMO_USERS: DemoUser[] = [
  {
    slack_id: DEMO_USER_IDS.DJ_PHOENIX,
    display_name: "DJ Phoenix",
    avatar_url: "https://i.pravatar.cc/150?u=dj-phoenix",
    email: "phoenix@demo.local",
    is_admin: 0,
    points: 145,
    streak_days: 3,
  },
  {
    slack_id: DEMO_USER_IDS.MELODY_QUEEN,
    display_name: "Melody Queen",
    avatar_url: "https://i.pravatar.cc/150?u=melody-queen",
    email: "melody@demo.local",
    is_admin: 0,
    points: 98,
    streak_days: 2,
  },
  {
    slack_id: DEMO_USER_IDS.BASS_DROP,
    display_name: "Bass Drop",
    avatar_url: "https://i.pravatar.cc/150?u=bass-drop",
    email: "bass@demo.local",
    is_admin: 0,
    points: 42,
    streak_days: 0,
  },
  {
    slack_id: DEMO_USER_IDS.CHILL_VIBES,
    display_name: "Chill Vibes",
    avatar_url: "https://i.pravatar.cc/150?u=chill-vibes",
    email: "chill@demo.local",
    is_admin: 0,
    points: 15,
    streak_days: 0,
  },
  {
    slack_id: DEMO_USER_IDS.DEMO_ADMIN,
    display_name: "Demo Admin",
    avatar_url: "https://i.pravatar.cc/150?u=demo-admin",
    email: "admin@demo.local",
    is_admin: 1,
    points: 200,
    streak_days: 5,
  },
];

export interface DemoSong {
  youtube_id: string;
  title: string;
  genre: string;
  duration_seconds: number;
  owner_idx: number;
  status: string;
}

export const DEMO_SONGS: DemoSong[] = [
  {
    youtube_id: "dQw4w9WgXcQ",
    title: "Rick Astley - Never Gonna Give You Up",
    genre: "Pop",
    duration_seconds: 213,
    owner_idx: 0,
    status: "active",
  },
  {
    youtube_id: "fJ9rUzIMcZQ",
    title: "Queen - Bohemian Rhapsody",
    genre: "Rock",
    duration_seconds: 354,
    owner_idx: 1,
    status: "active",
  },
  {
    youtube_id: "9bZkp7q19f0",
    title: "PSY - GANGNAM STYLE",
    genre: "K-Pop",
    duration_seconds: 252,
    owner_idx: 2,
    status: "active",
  },
  {
    youtube_id: "kXYiU_JCYtU",
    title: "Linkin Park - Numb",
    genre: "Rock",
    duration_seconds: 187,
    owner_idx: 0,
    status: "active",
  },
  {
    youtube_id: "hTWKbfoikeg",
    title: "Nirvana - Smells Like Teen Spirit",
    genre: "Rock",
    duration_seconds: 301,
    owner_idx: 3,
    status: "active",
  },
  {
    youtube_id: "YQHsXMglC9A",
    title: "Adele - Hello",
    genre: "Pop",
    duration_seconds: 367,
    owner_idx: 1,
    status: "active",
  },
  {
    youtube_id: "RgKAFK5djSk",
    title: "Wiz Khalifa - See You Again ft. Charlie Puth",
    genre: "Hip-Hop",
    duration_seconds: 237,
    owner_idx: 4,
    status: "active",
  },
  {
    youtube_id: "JGwWNGJdvx8",
    title: "Ed Sheeran - Shape of You",
    genre: "Pop",
    duration_seconds: 263,
    owner_idx: 2,
    status: "active",
  },
  {
    youtube_id: "CevxZvSJLk8",
    title: "Katy Perry - Roar",
    genre: "Pop",
    duration_seconds: 263,
    owner_idx: 0,
    status: "played",
  },
  {
    youtube_id: "OPf0YbXqDm0",
    title: "Mark Ronson - Uptown Funk ft. Bruno Mars",
    genre: "Pop",
    duration_seconds: 270,
    owner_idx: 1,
    status: "played",
  },
  {
    youtube_id: "09R8_2nJtjg",
    title: "Maroon 5 - Sugar",
    genre: "Pop",
    duration_seconds: 235,
    owner_idx: 3,
    status: "played",
  },
  {
    youtube_id: "kJQP7kiw5Fk",
    title: "Luis Fonsi - Despacito ft. Daddy Yankee",
    genre: "Reggaeton",
    duration_seconds: 282,
    owner_idx: 2,
    status: "suspended",
  },
  {
    youtube_id: "2Vv-BfVoq4g",
    title: "Ed Sheeran - Perfect",
    genre: "Pop",
    duration_seconds: 263,
    owner_idx: 4,
    status: "active",
  },
];

export const DEMO_VOTES: Record<number, number[]> = {
  0: [1, 2, 3, 4],
  1: [0, 2, 3],
  2: [0, 1, 4],
  3: [1, 2],
  4: [0, 1],
  5: [0, 3],
  6: [0, 1, 2],
  7: [0, 1],
  12: [0, 1, 2],
};

export const DEMO_FLAGS: Array<{ song_idx: number; user_idx: number; reason: string | null }> = [
  { song_idx: 11, user_idx: 0, reason: "Not appropriate for work" },
  { song_idx: 11, user_idx: 1, reason: "Overplayed" },
  { song_idx: 11, user_idx: 3, reason: null },
  { song_idx: 11, user_idx: 4, reason: "Too loud" },
  { song_idx: 11, user_idx: 2, reason: "Genre not suitable" },
];

export const DEMO_ACHIEVEMENTS: Array<{ user_idx: number; type: AchievementType }> = [
  { user_idx: 0, type: "early_bird" },
  { user_idx: 0, type: "streak_keeper" },
  { user_idx: 1, type: "crowd_pleaser" },
  { user_idx: 1, type: "genre_master" },
  { user_idx: 4, type: "dj_of_week" },
];
