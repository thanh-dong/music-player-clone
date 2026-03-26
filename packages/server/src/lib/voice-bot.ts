import type { VoiceAnnouncement, VoiceTemplate } from "@music-player/shared";
import {
  renderTemplate,
  VOICE_BOT_CACHE_MAX_SIZE,
  VOICE_BOT_SKIP_THRESHOLD_MS,
  VOICE_TEMPLATES,
} from "@music-player/shared";
import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";
import { z } from "zod";
import { isDemoContext } from "./db.js";
import { getAppState, setAppState } from "./slack-notify.js";
import { todayHCM } from "./time.js";

// ── LRU Cache ────────────────────────────────────────────────────────

interface CacheEntry {
  audioData: string;
  duration: number;
}

const cache = new Map<string, CacheEntry>();

function getCached(key: string): CacheEntry | undefined {
  const entry = cache.get(key);
  if (entry) {
    // Move to end (most recently used)
    cache.delete(key);
    cache.set(key, entry);
  }
  return entry;
}

function setCached(key: string, entry: CacheEntry): void {
  if (cache.size >= VOICE_BOT_CACHE_MAX_SIZE) {
    // Delete oldest entry (first key)
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) {
      cache.delete(oldest);
    }
  }
  cache.set(key, entry);
}

// ── Edge TTS (free, natural Vietnamese voices) ──────────────────────

// Vietnamese voices:
//   vi-VN-NamMinhNeural  — Male (energetic, good for MC style)
//   vi-VN-HoaiMyNeural   — Female
const VOICE_NAME = process.env.EDGE_TTS_VOICE ?? "vi-VN-NamMinhNeural";

interface GenerateResult {
  audioData: string;
  duration: number;
}

interface ProsodyOptions {
  rate?: string;
  pitch?: string;
  volume?: string;
}

/** Escape XML special characters so the text is safe inside SSML tags. */
function escapeForSsml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

async function synthesize(
  text: string,
  prosody: ProsodyOptions | undefined,
): Promise<GenerateResult> {
  const safeText = escapeForSsml(text);
  const tts = new MsEdgeTTS();
  await tts.setMetadata(VOICE_NAME, OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3);

  console.log(
    "[voice-bot] TTS metadata set, calling toStream...",
    prosody ? "with prosody" : "plain",
  );

  const { audioStream } = prosody ? tts.toStream(safeText, prosody) : tts.toStream(safeText);

  // Collect stream into buffer with a 15-second timeout
  const chunks: Buffer[] = [];
  let eventLog = "";
  await new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(() => {
      tts.close();
      reject(new Error(`Edge TTS timed out after 15s (events: ${eventLog})`));
    }, 15_000);

    audioStream.on("data", (chunk: Buffer) => {
      if (chunks.length === 0) eventLog += "data ";
      chunks.push(chunk);
    });
    audioStream.on("end", () => {
      eventLog += "end ";
      clearTimeout(timeout);
      resolve();
    });
    audioStream.on("error", (err: Error) => {
      eventLog += `error(${err.message}) `;
      clearTimeout(timeout);
      reject(err);
    });
    audioStream.on("close", () => {
      eventLog += "close ";
    });
  });

  tts.close();

  const buffer = Buffer.concat(chunks);
  console.log("[voice-bot] TTS result:", buffer.byteLength, "bytes, events:", eventLog);

  if (buffer.byteLength === 0) {
    throw new Error("Edge TTS returned empty audio");
  }

  const audioData = buffer.toString("base64");

  // Estimate duration from MP3 buffer size
  // MP3 at ~96kbps: duration ≈ bytes / (96000/8)
  const estimatedDuration = buffer.byteLength / 12000;

  return { audioData, duration: Math.round(estimatedDuration * 10) / 10 };
}

// Funny MC prosody: fast-talking, high-energy, exaggerated pitch like a hype man
const MC_PROSODY: ProsodyOptions = { rate: "+25%", pitch: "+15Hz", volume: "+10%" };

async function generateAnnouncement(text: string): Promise<GenerateResult> {
  console.log("[voice-bot] Generating TTS with Edge voice:", VOICE_NAME, "| text:", text);

  // Attempt 1: MC-style prosody
  try {
    return await synthesize(text, MC_PROSODY);
  } catch (err) {
    console.warn("[voice-bot] TTS attempt 1 (with prosody) failed:", err);
  }

  // Wait before retry — Edge TTS WebSocket may need time to recover
  await new Promise((r) => setTimeout(r, 1500));

  // Attempt 2: Plain TTS without prosody (more reliable fallback)
  try {
    return await synthesize(text, undefined);
  } catch (err) {
    console.warn("[voice-bot] TTS attempt 2 (plain) failed:", err);
  }

  await new Promise((r) => setTimeout(r, 1500));

  // Attempt 3: Plain TTS, last try
  return await synthesize(text, undefined);
}

// ── Smart skip ───────────────────────────────────────────────────────

export function shouldSkipAnnouncement(): boolean {
  const lastAnnouncement = getAppState("voice_bot_last_announcement");
  if (!lastAnnouncement) return false;

  const elapsed = Date.now() - new Date(lastAnnouncement).getTime();
  return elapsed < VOICE_BOT_SKIP_THRESHOLD_MS;
}

/** Reset the skip timer so the next announcement is not throttled.
 *  Call this before prepareAnnouncement when manually switching songs. */
export function resetAnnouncementSkipTimer(): void {
  setAppState("voice_bot_last_announcement", "");
}

// ── Template management ──────────────────────────────────────────────

const voiceTemplateArraySchema = z.array(z.object({ id: z.string(), template: z.string() }));

export function getCustomTemplates(): VoiceTemplate[] {
  const raw = getAppState("voice_bot_custom_templates");
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    const result = voiceTemplateArraySchema.safeParse(parsed);
    return result.success ? result.data : [];
  } catch {
    return [];
  }
}

export function saveCustomTemplates(templates: VoiceTemplate[]): void {
  setAppState("voice_bot_custom_templates", JSON.stringify(templates));
}

export function getAllTemplates(): VoiceTemplate[] {
  return [...VOICE_TEMPLATES, ...getCustomTemplates()];
}

let lastTemplateId: string | null = null;

export function selectTemplate(): VoiceTemplate {
  const all = getAllTemplates();
  const available = all.filter((t) => t.id !== lastTemplateId);
  const pool = available.length > 0 ? available : all;
  const selected = pool[Math.floor(Math.random() * pool.length)];
  lastTemplateId = selected.id;
  return selected;
}

// ── Generate for test (bypasses enabled/skip checks) ────────────────

export async function generateTestAnnouncement(
  songTitle: string,
  addedBy: string,
): Promise<VoiceAnnouncement> {
  const template = selectTemplate();
  const text = renderTemplate(template, songTitle, addedBy);

  let result = getCached(text);
  if (!result) {
    result = await generateAnnouncement(text);
    setCached(text, result);
  }

  return {
    audioData: result.audioData,
    duration: result.duration,
    songTitle,
    addedBy,
    templateId: template.id,
    introductionText: null,
  };
}

// ── Main orchestration ───────────────────────────────────────────────

export async function prepareAnnouncement(
  songTitle: string,
  addedBy: string,
  songId?: number,
): Promise<VoiceAnnouncement | null> {
  console.log(
    "[voice-bot] prepareAnnouncement called:",
    songTitle,
    "by",
    addedBy,
    "songId:",
    songId,
  );

  // Skip in demo mode
  if (isDemoContext()) {
    console.log("[voice-bot] Skipping: demo mode");
    return null;
  }

  // Check if enabled (defaults to enabled)
  const enabledState = getAppState("voice_bot_enabled");
  if (enabledState === "0") {
    console.log("[voice-bot] Skipping: voice bot disabled (state:", enabledState, ")");
    return null;
  }

  // Smart skip
  if (shouldSkipAnnouncement()) {
    console.log("[voice-bot] Skipping announcement: too soon since last one");
    return null;
  }

  // Try to use stored MC introduction from LLM, fall back to template
  let text: string;
  let templateId: string;
  let introductionText: string | null = null;

  if (songId) {
    const { getIntroduction } = await import("./llm-intro.js");
    introductionText = getIntroduction(songId);
  }

  if (introductionText) {
    text = introductionText;
    templateId = "llm-intro";
    console.log("[voice-bot] Using LLM introduction:", text);
  } else {
    const template = selectTemplate();
    text = renderTemplate(template, songTitle, addedBy);
    templateId = template.id;
    console.log("[voice-bot] Using template:", templateId, "| Text:", text);
  }

  try {
    // Check cache
    let result = getCached(text);
    if (!result) {
      result = await generateAnnouncement(text);
      setCached(text, result);
    }

    // Update stats — reset daily counter if date changed
    const now = new Date().toISOString();
    const today = todayHCM();
    const lastDate = getAppState("voice_bot_announcements_date");
    const todayCount =
      lastDate === today
        ? Number.parseInt(getAppState("voice_bot_announcements_today") ?? "0", 10)
        : 0;
    setAppState("voice_bot_last_announcement", now);
    setAppState("voice_bot_announcements_today", String(todayCount + 1));
    setAppState("voice_bot_announcements_date", today);
    setAppState("voice_bot_last_announcement_text", text);

    return {
      audioData: result.audioData,
      duration: result.duration,
      songTitle,
      addedBy,
      templateId,
      introductionText,
    };
  } catch (err) {
    console.error("[voice-bot] Failed to generate announcement:", err);
    return null;
  }
}
