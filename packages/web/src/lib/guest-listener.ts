import type { ListenerInfo } from "@music-player/shared";

const GUEST_LISTENER_STORAGE_KEY = "silentiumfm:guest-listener";
const GUEST_LISTENER_SCHEMA_VERSION = 2;

const HYPERCAR_BRANDS = [
  "Bugatti",
  "Lamborghini",
  "Ferrari",
  "Koenigsegg",
  "Pagani",
  "McLaren",
  "Rimac",
  "Hennessey",
  "Aston Martin",
  "Lotus",
] as const;

const HYPERCAR_MODELS = [
  "Aventador",
  "Huracan",
  "Revuelto",
  "Chiron",
  "Divo",
  "La Voiture Noire",
  "Jesko",
  "Regera",
  "Huayra",
  "Utopia",
  "P1",
  "Senna",
  "F1",
  "LaFerrari",
  "F80",
  "Nevera",
  "Valkyrie",
  "Evija",
  "Venom F5",
] as const;

type StoredGuestListener = ListenerInfo & { seed: string; version: number };

function pickRandom<T>(items: readonly T[]): T {
  return items[Math.floor(Math.random() * items.length)] as T;
}

function randomSeed(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID().slice(0, 8);
  }

  return Math.random().toString(36).slice(2, 10);
}

function buildDisplayName(seed: string): string {
  const brand = pickRandom(HYPERCAR_BRANDS);
  const model = pickRandom(HYPERCAR_MODELS);
  const edition = seed.slice(0, 2).toUpperCase();
  return `${brand} ${model} ${edition}`;
}

function buildAvatarUrl(seed: string): string {
  const encodedSeed = encodeURIComponent(seed);
  return `https://api.dicebear.com/9.x/thumbs/svg?seed=${encodedSeed}`;
}

function parseStoredGuest(raw: string | null): StoredGuestListener | null {
  if (!raw) return null;

  try {
    const parsed = JSON.parse(raw) as Partial<StoredGuestListener>;
    if (
      typeof parsed?.slack_id !== "string" ||
      typeof parsed?.display_name !== "string" ||
      (parsed?.avatar_url !== null && typeof parsed?.avatar_url !== "string") ||
      typeof parsed?.seed !== "string" ||
      parsed?.version !== GUEST_LISTENER_SCHEMA_VERSION
    ) {
      return null;
    }

    return {
      slack_id: parsed.slack_id,
      display_name: parsed.display_name,
      avatar_url: parsed.avatar_url,
      seed: parsed.seed,
      version: parsed.version,
    };
  } catch {
    return null;
  }
}

export function getOrCreateGuestListener(): ListenerInfo | null {
  if (typeof window === "undefined") return null;
  if (
    typeof window.localStorage?.getItem !== "function" ||
    typeof window.localStorage?.setItem !== "function"
  ) {
    return null;
  }

  const stored = parseStoredGuest(window.localStorage.getItem(GUEST_LISTENER_STORAGE_KEY));
  if (stored) {
    return {
      slack_id: stored.slack_id,
      display_name: stored.display_name,
      avatar_url: stored.avatar_url,
    };
  }

  const seed = randomSeed();
  const created: StoredGuestListener = {
    slack_id: `guest_${seed}`,
    display_name: buildDisplayName(seed),
    avatar_url: buildAvatarUrl(seed),
    seed,
    version: GUEST_LISTENER_SCHEMA_VERSION,
  };

  window.localStorage.setItem(GUEST_LISTENER_STORAGE_KEY, JSON.stringify(created));

  return {
    slack_id: created.slack_id,
    display_name: created.display_name,
    avatar_url: created.avatar_url,
  };
}
