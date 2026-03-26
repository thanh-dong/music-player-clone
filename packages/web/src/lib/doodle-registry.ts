export type DoodleName =
  | "coffee-sip"
  | "music-note-dance"
  | "sad-headphone"
  | "confetti-burst"
  | "floating-notes";

interface DoodleConfig {
  src: string;
  width: number;
  height: number;
}

export const DOODLE_REGISTRY: Record<DoodleName, DoodleConfig> = {
  "coffee-sip": { src: "/lottie/coffee-sip.json", width: 120, height: 120 },
  "music-note-dance": { src: "/lottie/music-note-dance.json", width: 80, height: 80 },
  "sad-headphone": { src: "/lottie/sad-headphone.json", width: 120, height: 120 },
  "confetti-burst": { src: "/lottie/confetti-burst.json", width: 200, height: 200 },
  "floating-notes": { src: "/lottie/floating-notes.json", width: 100, height: 100 },
};
