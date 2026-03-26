# Task 54 — Vietnamese Voice Bot

**Phase:** 6 — Future Enhancements
**Depends on:** 28 (auto-advance), 33-yt-dlp-audio-streaming (audio streaming)
**Blocks:** —
**Branch:** `feat/mc-voice`

---

## Goal

Add a Vietnamese voice announcement system that plays before each song transition with a humorous, DJ-style delivery. Uses Microsoft Edge TTS (free, no API key) for audio generation + LLM-generated dynamic introductions per song.

**Triggers:** When a song ends naturally (auto-advance) OR when admin clicks "Next" to skip to the next song.

**Announcement content:** Two modes:
1. **LLM-generated** (primary): When a song is added, an OpenAI-compatible LLM generates a short, funny MC-style introduction. Stored in `songs.mc_introduction` and used at play time.
2. **Template fallback**: If no LLM intro exists, uses one of 10 rotating humorous Vietnamese templates from `packages/shared/src/voice-templates.ts`.

**Audio flow:** Voice announcement plays → during last 2 seconds, song fades in at 20% volume → announcement ends → song reaches full volume.

**Controls:** Admin-only via `/admin/voice-bot` settings page (toggle, volume, test button, template preview).

**Smart skip:** Auto-skip announcements if transitions happen within 10 seconds (prevents spam during rapid skipping).

---

## UI: Screen — Voice Bot Admin (`/admin/voice-bot`)

New admin-only page with controls for the voice bot feature:

**Components:**
- Page header: "Voice Bot Settings"
- Enable/disable toggle switch (default: off)
- Volume slider (0-150%, default: 100%)
- Template preview section (display all 10 Vietnamese templates with {{song}} and {{user}} placeholders)
- "Test Announcement" button (generates and plays a sample announcement using test data)
- Stats display: "Announcements today: N", "Last played: [time]"

**Accessibility:**
- Toggle has proper aria-label
- Volume slider has live value announcement
- Test button shows loading state while generating

**Mobile responsive:**
- Stack controls vertically on mobile
- Touch-friendly toggle and slider

---

## Server Routes

### `POST /internal/admin/voice-bot/status`
Return current voice bot configuration and stats.

**Response:**
```typescript
{
  success: true,
  data: {
    enabled: boolean,
    volume: number,  // 0.0 - 1.5
    templates: VoiceTemplate[],
    stats: {
      announcementsToday: number,
      lastPlayedAt: string | null,  // ISO timestamp
      lastAnnouncementText: string | null
    }
  }
}
```

### `POST /internal/admin/voice-bot/toggle`
Enable or disable the voice bot feature.

**Request:**
```typescript
{ enabled: boolean }
```

**Response:** `{ success: true, data: { enabled: boolean } }`

**Broadcast:** Socket.IO event `voice:bot:status` to all clients

### `POST /internal/admin/voice-bot/volume`
Set the announcement volume relative to music volume.

**Request:**
```typescript
{ volume: number }  // 0.0 - 1.5
```

**Response:** `{ success: true, data: { volume: number } }`

**Broadcast:** Socket.IO event `voice:bot:volume` to all clients

### `POST /internal/admin/voice-bot/test`
Generate and return a test announcement for preview.

**Request:** (empty body)

**Response:**
```typescript
{
  success: true,
  data: {
    audioData: string,  // base64 encoded MP3
    duration: number,   // seconds
    text: string        // the generated text
  }
}
```

### Socket.IO Events

**`voice:announcement`** — Emitted when an announcement should play
```typescript
{
  audioData: string,   // base64 encoded MP3
  duration: number,    // seconds
  songTitle: string,
  addedBy: string,
  templateId: string,
  introductionText: string | null  // LLM-generated intro if available
}
```

**`voice:bot:status`** — Emitted when voice bot enabled/disabled
```typescript
{ enabled: boolean }
```

**`voice:bot:volume`** — Emitted when volume changes
```typescript
{ volume: number }
```

**`voice:bot:disabled`** — Emitted when voice bot is disabled
```typescript
(no payload)
```

---

## Database

### `app_state` table (voice bot config):

| Key | Value | Description |
|-----|-------|-------------|
| `voice_bot_enabled` | "0" or "1" | Whether voice bot is active |
| `voice_bot_volume` | "1.0" | Volume multiplier (0.0 - 1.5) |
| `voice_bot_last_announcement` | timestamp | ISO timestamp of last announcement |
| `voice_bot_announcements_today` | "5" | Count of announcements today |
| `voice_bot_last_announcement_text` | text | Last announcement text for stats |
| `voice_bot_custom_templates` | JSON | Admin-added custom templates |

### `songs` table (migration V12):

| Column | Type | Description |
|--------|------|-------------|
| `mc_introduction` | TEXT (nullable) | LLM-generated MC-style introduction for voice bot |

---

## Environment Variables

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `EDGE_TTS_VOICE` | No | `vi-VN-NamMinhNeural` | Microsoft Edge TTS voice (free, no API key) |
| `LLM_API_URL` | No | `http://localhost:11434/v1/chat/completions` | OpenAI-compatible API endpoint for song intros |
| `LLM_API_KEY` | No | — | API key (required for Groq/OpenRouter, not for Ollama) |
| `LLM_MODEL` | No | `openrouter/free` | LLM model ID |

---

## Acceptance Criteria

- [x] Voice bot is disabled by default; admin can enable via `/admin/voice-bot` page
- [x] When enabled, Vietnamese announcement plays before each song (both auto-advance and manual "Next")
- [x] Announcement includes song title and user who added it
- [x] Uses 10 rotating humorous templates as fallback (stored in `packages/shared/src/voice-templates.ts`)
- [x] LLM-generated MC-style introductions stored per song in `songs.mc_introduction`
- [x] Voice bot prefers LLM intro when available, falls back to random template
- [x] Audio fades in song during final 2 seconds of announcement (DJ-style crossfade)
- [x] Announcements skip automatically if another transition occurs within 10 seconds (smart skip)
- [x] Admin can adjust volume (0-150%) relative to music
- [x] Test button generates and plays sample announcement immediately
- [x] In-memory LRU cache (max 50 entries) prevents re-generating same announcements
- [x] If TTS or LLM fails, logs error and continues normal playback (graceful degradation)
- [x] Voice bot is disabled in demo mode (no API usage during demos)
- [x] Socket.IO events broadcast announcement audio to all connected clients
- [x] All new server routes follow tuple-return `validate()` pattern
- [x] All new components have proper TypeScript types with explicit return types
- [ ] LLM intro generation needs a reliable free model (OpenRouter free router may pick thinking models)

---

## Architecture

### TTS Engine: Microsoft Edge TTS (free)

Uses `msedge-tts` package — free, natural Vietnamese voices, no API key needed.

- Default voice: `vi-VN-NamMinhNeural` (male, energetic MC style)
- Alternative: `vi-VN-HoaiMyNeural` (female)
- MC-style prosody: rate +25%, pitch +15Hz, volume +10%
- Fallback: plain TTS without prosody if SSML fails
- 15-second timeout per attempt, 3 retry attempts

### LLM Song Introduction (`packages/server/src/lib/llm-intro.ts`)

Generates dynamic MC-style introductions using any OpenAI-compatible API:

**Flow:**
1. User adds song → `addSongCore()` inserts into DB
2. Fire-and-forget: `generateAndStoreIntroduction(songId, title, userName, genre)`
3. LLM generates a 2-3 sentence funny Vietnamese introduction
4. Stored in `songs.mc_introduction` column

**At play time:**
1. `prepareAnnouncement(title, addedBy, songId)` checks `songs.mc_introduction`
2. If found → TTS speaks the LLM intro (templateId = `"llm-intro"`)
3. If not found → falls back to random template from `voice-templates.ts`

**LLM prompt:** System prompt instructs the LLM to act as a Vietnamese MC — humorous, concise (2-3 sentences), mentioning song title and submitter name. Genre hint included when available.

**Compatibility:** Works with Ollama (local), Groq, OpenRouter, or any OpenAI-compatible endpoint.

### Voice Templates (Vietnamese) — Fallback

10 built-in templates in `packages/shared/src/voice-templates.ts` with `{{song}}` and `{{user}}` placeholders. Admins can add custom templates via the admin page. Template selection avoids repeating the last-used template.

### Audio Flow Timing

1. Announcement starts (t=0)
2. At t=(duration-2)s: Song volume drops to 20% (crossfade begins)
3. At t=duration: Announcement ends, music volume restores to 100%
4. Normal playback continues

### Client-Side Audio (`useVoiceBot` hook)

- Listens to Socket.IO `voice:announcement` events
- Plays base64 MP3 via HTMLAudioElement (no user gesture required)
- Crossfade: reduces music volume to 20% during announcement
- 2-second fade-in/out transitions
- Volume clamped to 1.0 for HTMLAudioElement (supports up to 1.5 via control UI)

### Smart Skip Logic

```typescript
const SKIP_THRESHOLD_MS = 10_000;

function shouldSkipAnnouncement(): boolean {
  const lastAnnouncement = getAppState("voice_bot_last_announcement");
  if (!lastAnnouncement) return false;
  const elapsed = Date.now() - new Date(lastAnnouncement).getTime();
  return elapsed < SKIP_THRESHOLD_MS;
}
```

---

## Key Files

| File | Purpose |
|------|---------|
| `packages/server/src/lib/voice-bot.ts` | TTS generation, template management, announcement orchestration |
| `packages/server/src/lib/llm-intro.ts` | LLM API integration for song introductions |
| `packages/server/src/routes/internal/admin-voice-bot.ts` | Admin API routes (status, toggle, volume, test, templates) |
| `packages/server/src/lib/now-playing.ts` | Auto-advance flow, triggers voice announcement |
| `packages/server/src/routes/internal/admin-playback.ts` | Manual play-song, triggers voice announcement |
| `packages/server/src/lib/add-song.ts` | Song addition, triggers LLM intro generation |
| `packages/server/src/lib/db-schema.ts` | Migration V12: `songs.mc_introduction` column |
| `packages/shared/src/voice-templates.ts` | 10 Vietnamese MC templates + `renderTemplate()` |
| `packages/shared/src/types.ts` | `VoiceAnnouncement`, `VoiceBotStatus`, `VoiceTemplate` types |
| `packages/web/src/hooks/useVoiceBot.ts` | Client-side announcement playback with crossfade |
| `packages/web/src/routes/_app/admin/voice-bot.tsx` | Admin settings page UI |
| `packages/web/src/lib/voice-bot.ts` | Client server functions for admin API |
