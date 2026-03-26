# Block Song YouTube Preview Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** Auto-fetch YouTube video title and thumbnail when an admin pastes a URL into the Block Song modal, and show real thumbnails in the blocked songs list.

**Architecture:** Pure web-layer change — no server routes added. The existing `previewSong` server function in `packages/web/src/lib/songs.ts` already calls `/internal/songs/preview` (YouTube oEmbed) and returns `{ youtube_id, title, thumbnail_url }`. The modal gains debounced auto-fetch on URL blur; the blocked songs list derives thumbnails from `youtube_id` directly via `i.ytimg.com`.

**Tech Stack:** React 19, TanStack Start server functions, Tailwind CSS v4, existing `previewSong` from `songs.ts`

---

### Task 1: Add debounced preview fetch to BlockSongModal

**Files:**
- Modify: `packages/web/src/routes/_app/admin/blacklist.tsx`

This is a UI-only change. No tests needed (no server logic). The task is self-contained within `BlockSongModal`.

**Step 1: Read the current modal code**

Read `packages/web/src/routes/_app/admin/blacklist.tsx` lines 31–142 to confirm the current state before editing.

**Step 2: Implement the updated BlockSongModal**

Replace the `BlockSongModal` function (lines 39–142) with the version below. Key changes:
- Add `thumbnail`, `isFetchingPreview`, `previewError` state
- Add `useEffect` debounce on `urlOrId` that calls `previewSong`
- Convert raw 11-char YouTube ID to a full URL before calling `previewSong` (it requires `.url()`)
- Show thumbnail preview image (120×68px) above the form fields
- Show spinner while fetching
- Show inline error below URL field on failure
- Auto-fill `title` on success (field stays editable)
- Clear preview state when URL field is cleared

```typescript
// Replace BlockSongModal (lines 39–142) in packages/web/src/routes/_app/admin/blacklist.tsx

// Add to imports at top of file:
import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { previewSong } from "../../../lib/songs.js";

// Replace BlockSongModalProps interface:
interface BlockSongModalProps {
  onClose: () => void;
  onBlock: (youtubeId: string, title: string, reason?: string) => void;
  isPending: boolean;
}

// Replace BlockSongModal function:
function BlockSongModal({ onClose, onBlock, isPending }: BlockSongModalProps): ReactNode {
  const [urlOrId, setUrlOrId] = useState("");
  const [title, setTitle] = useState("");
  const [reason, setReason] = useState("");
  const [thumbnail, setThumbnail] = useState<string | null>(null);
  const [isFetchingPreview, setIsFetchingPreview] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  function toYoutubeUrl(input: string): string | null {
    const trimmed = input.trim();
    if (!trimmed) return null;
    // Already a valid-looking URL
    if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) return trimmed;
    // Raw 11-char YouTube ID
    if (/^[A-Za-z0-9_-]{11}$/.test(trimmed)) {
      return `https://www.youtube.com/watch?v=${trimmed}`;
    }
    return null;
  }

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);

    const url = toYoutubeUrl(urlOrId);
    if (!url) {
      setThumbnail(null);
      setPreviewError(null);
      setTitle("");
      return;
    }

    debounceRef.current = setTimeout(async () => {
      setIsFetchingPreview(true);
      setPreviewError(null);
      try {
        const preview = await previewSong({ data: { youtube_url: url } });
        setTitle(preview.title);
        setThumbnail(preview.thumbnail_url);
      } catch {
        setPreviewError("Could not fetch video info. Check the URL and try again.");
        setThumbnail(null);
      } finally {
        setIsFetchingPreview(false);
      }
    }, 300);

    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [urlOrId]);

  function extractYoutubeId(input: string): string {
    const urlMatch = input.match(
      /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([A-Za-z0-9_-]{11})/,
    );
    if (urlMatch) return urlMatch[1];
    if (/^[A-Za-z0-9_-]{11}$/.test(input.trim())) return input.trim();
    return input.trim();
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const youtubeId = extractYoutubeId(urlOrId);
    if (!youtubeId || !title.trim()) return;
    onBlock(youtubeId, title.trim(), reason.trim() || undefined);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60">
      <div className="flex w-120 flex-col gap-4 rounded-xl bg-surface p-6">
        <div className="flex items-center justify-between">
          <h2 className="font-jakarta text-lg font-bold text-text-primary">Block Song</h2>
          <button
            type="button"
            onClick={onClose}
            className="text-text-muted hover:text-text-primary"
          >
            <X size={18} />
          </button>
        </div>

        {/* Thumbnail preview */}
        {thumbnail && (
          <img
            src={thumbnail}
            alt="Video thumbnail"
            className="h-17 w-[120px] self-center rounded-md object-cover"
          />
        )}

        <form onSubmit={handleSubmit} className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="block-song-url" className="text-[13px] font-medium text-text-secondary">
              YouTube URL or ID
            </label>
            <input
              id="block-song-url"
              type="text"
              value={urlOrId}
              onChange={(e) => setUrlOrId(e.target.value)}
              placeholder="https://youtube.com/watch?v=... or dQw4w9WgXcQ"
              className="rounded-lg bg-surface-elevated px-3 py-2 text-[14px] text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-1 focus:ring-red-accent"
              required
            />
            {previewError && (
              <span className="text-[11px] text-red-accent">{previewError}</span>
            )}
          </div>
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="block-song-title"
              className="text-[13px] font-medium text-text-secondary"
            >
              Song Title
              {isFetchingPreview && (
                <Loader2 size={12} className="ml-1.5 inline animate-spin text-text-muted" />
              )}
            </label>
            <input
              id="block-song-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Song title"
              className="rounded-lg bg-surface-elevated px-3 py-2 text-[14px] text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-1 focus:ring-red-accent"
              required
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="block-song-reason"
              className="text-[13px] font-medium text-text-secondary"
            >
              Reason (optional)
            </label>
            <textarea
              id="block-song-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Why is this song being blocked?"
              rows={2}
              className="resize-none rounded-lg bg-surface-elevated px-3 py-2 text-[14px] text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-1 focus:ring-red-accent"
            />
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg bg-surface-elevated px-4 py-2 text-[13px] font-medium text-text-secondary hover:text-text-primary"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="flex items-center gap-2 rounded-lg bg-red-accent px-4 py-2 text-[13px] font-semibold text-white hover:opacity-90 disabled:opacity-50"
            >
              <Ban size={14} />
              {isPending ? "Blocking..." : "Block Song"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
```

**Important notes on the edit:**
- The existing `import { useState } from "react"` at line 5 must be updated to `import { useEffect, useRef, useState } from "react"`
- Add `import { Loader2 } from "lucide-react"` to the lucide import line (line 4): `import { Ban, Loader2, X } from "lucide-react"`
- Add `import { previewSong } from "../../../lib/songs.js"` — new import
- The `FormEvent` import is already present via `import type { FormEvent, ReactNode } from "react"`

**Step 3: Type-check and lint**

```bash
pnpm -r typecheck && pnpm lint
```

Expected: no errors. If lint issues, run `pnpm lint:fix`.

**Step 4: Commit**

```bash
git add packages/web/src/routes/_app/admin/blacklist.tsx
git commit -m "feat(web): auto-fetch YouTube title and thumbnail in Block Song modal"
```

---

### Task 2: Show real thumbnails in the blocked songs list

**Files:**
- Modify: `packages/web/src/routes/_app/admin/blacklist.tsx`

**Step 1: Find the gray placeholder in the blocked songs list**

In the blocked songs list (around line 294), find:
```tsx
{/* Thumbnail placeholder */}
<div className="h-10 w-10 shrink-0 rounded-md bg-surface-hover" />
```

**Step 2: Replace placeholder with actual thumbnail image**

Replace that `<div>` with an `<img>` that loads the YouTube thumbnail from `i.ytimg.com`, with an `onError` fallback to show the gray placeholder:

```tsx
<YouTubeThumbnail youtubeId={song.youtube_id} />
```

Add this small helper component above `BlacklistPage` (after the `GenreToggle` component):

```tsx
// ── YouTube Thumbnail ──────────────────────────────────────────────────

interface YouTubeThumbnailProps {
  youtubeId: string;
}

function YouTubeThumbnail({ youtubeId }: YouTubeThumbnailProps): ReactNode {
  const [imgError, setImgError] = useState(false);

  if (imgError) {
    return <div className="h-10 w-10 shrink-0 rounded-md bg-surface-hover" />;
  }

  return (
    <img
      src={`https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg`}
      alt=""
      className="h-10 w-10 shrink-0 rounded-md object-cover"
      onError={() => setImgError(true)}
    />
  );
}
```

**Step 3: Type-check and lint**

```bash
pnpm -r typecheck && pnpm lint
```

Expected: no errors.

**Step 4: Commit**

```bash
git add packages/web/src/routes/_app/admin/blacklist.tsx
git commit -m "feat(web): show YouTube thumbnails in blocked songs list"
```

---

### Task 3: Manual smoke test

**Step 1: Start the dev servers**

```bash
pnpm dev
```

Open `http://localhost:3000/admin/blacklist` in the browser (must be logged in as admin).

**Step 2: Test auto-fetch in modal**

1. Click "Block Song" to open the modal
2. Paste a YouTube URL (e.g. `https://www.youtube.com/watch?v=dQw4w9WgXcQ`)
3. Wait ~300ms — verify:
   - Spinner appears briefly next to "Song Title" label
   - Title field auto-fills with the video title
   - Thumbnail preview image appears above the form
4. Clear the URL field — verify title and thumbnail clear
5. Type a raw 11-char ID (e.g. `dQw4w9WgXcQ`) — verify same auto-fetch behavior
6. Type an invalid URL — verify inline error appears below URL field

**Step 3: Test blocked songs list thumbnails**

1. Block a song using the modal
2. Verify the newly blocked song row shows the YouTube thumbnail (not a gray box)
3. Verify the thumbnail is ~40×40px, rounded, and shows the correct video frame

**Step 4: Final typecheck**

```bash
pnpm -r typecheck
```

Expected: no errors.
