import db from "./db.js";

// ── Configuration ────────────────────────────────────────────────────
// Works with any OpenAI-compatible API: Ollama, Groq, OpenRouter, etc.
const LLM_API_URL = process.env.LLM_API_URL ?? "http://localhost:11434/v1/chat/completions";
const LLM_API_KEY = process.env.LLM_API_KEY ?? "";
const LLM_MODEL = process.env.LLM_MODEL ?? "openrouter/free";
const LLM_TIMEOUT_MS = 30_000;

const SYSTEM_PROMPT = `Bạn là một MC dẫn chương trình âm nhạc siêu hài hước, dí dỏm và nhiệt huyết.
Nhiệm vụ: Viết lời giới thiệu bài hát bằng tiếng Việt theo phong cách MC hoặc ca sĩ.

Quy tắc:
- Viết ngắn gọn, tối đa 2-3 câu
- Hài hước, dí dỏm, tạo không khí vui vẻ
- Đề cập tên bài hát và người chọn bài
- Có thể dùng các câu đùa về thể loại nhạc, ca sĩ, hoặc bài hát
- Phong cách như MC sân khấu hoặc DJ radio
- KHÔNG dùng emoji
- CHỈ trả về lời giới thiệu, không giải thích gì thêm`;

interface LlmResponse {
  choices: Array<{
    message: {
      content: string | null;
      reasoning: string | null;
    };
  }>;
}

/**
 * Call an OpenAI-compatible LLM to generate a short MC-style introduction
 * for a song. Returns null on any failure (non-fatal).
 */
async function callLlm(prompt: string): Promise<string | null> {
  if (!LLM_API_URL) return null;

  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (LLM_API_KEY) {
    headers.Authorization = `Bearer ${LLM_API_KEY}`;
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), LLM_TIMEOUT_MS);

    const res = await fetch(LLM_API_URL, {
      method: "POST",
      headers,
      signal: controller.signal,
      body: JSON.stringify({
        model: LLM_MODEL,
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: prompt },
        ],
        max_tokens: 512,
        temperature: 0.9,
      }),
    });

    clearTimeout(timeout);

    if (!res.ok) {
      console.error("[llm-intro] LLM API error:", res.status, await res.text());
      return null;
    }

    const raw = await res.json();
    console.log("[llm-intro] LLM raw response:", JSON.stringify(raw).slice(0, 500));
    const data = raw as LlmResponse;
    const content = data.choices?.[0]?.message?.content?.trim();
    if (!content) {
      console.warn("[llm-intro] LLM returned empty content");
      return null;
    }

    return content;
  } catch (err) {
    console.error("[llm-intro] Failed to call LLM:", err);
    return null;
  }
}

/**
 * Generate and store an MC-style introduction for a song.
 * Fire-and-forget — does not block song addition.
 */
export async function generateAndStoreIntroduction(
  songId: number,
  songTitle: string,
  addedByName: string,
  genre: string | null,
): Promise<void> {
  const genreHint = genre ? ` (thể loại: ${genre})` : "";
  const prompt = `Hãy viết lời giới thiệu cho bài hát "${songTitle}"${genreHint}, được chọn bởi ${addedByName}.`;

  console.log("[llm-intro] Generating introduction for:", songTitle, "by", addedByName);

  const introduction = await callLlm(prompt);
  if (!introduction) {
    console.log("[llm-intro] No introduction generated, skipping storage");
    return;
  }

  console.log("[llm-intro] Generated:", introduction);

  db.prepare("UPDATE songs SET mc_introduction = ?1 WHERE id = ?2").run(introduction, songId);
}

/**
 * Get the stored MC introduction for a song, if any.
 */
export function getIntroduction(songId: number): string | null {
  const row = db.prepare("SELECT mc_introduction FROM songs WHERE id = ?1").get(songId) as {
    mc_introduction: string | null;
  } | null;
  return row?.mc_introduction ?? null;
}
