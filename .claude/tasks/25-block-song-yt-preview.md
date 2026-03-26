# Task 25 — Block Song YouTube Preview

**Phase:** 1 — Core MVP (polish)
**Depends on:** 08 (blacklist), 04 (add-song)
**Blocks:** —

---

## Goal

When an admin opens the Block Song modal and types/pastes a YouTube URL or ID, the modal automatically fetches the video title and thumbnail via the existing `previewSong` server function (which calls `/internal/songs/preview` → YouTube oEmbed). The title auto-fills into the editable title field, and a thumbnail preview appears. In the blocked songs list, each row shows the actual YouTube thumbnail (derived from `youtube_id`) instead of a gray placeholder.

---

## UI: Block Song Modal (`/admin/blacklist`)

### Modal changes

- **URL field blur** triggers a 300ms debounced call to `previewSong({ url_or_id })`
- While fetching: small spinner shown inline near the title field
- On success: thumbnail preview image appears above the form (small, e.g. 120×68px, rounded), title field auto-fills with fetched title (remains editable)
- On error (invalid/private video): inline error message below URL field; title stays empty and editable
- Clearing the URL field clears thumbnail + title + error state
- Raw 11-char YouTube ID input also triggers fetch

### Blocked songs list changes

- Replace the gray `div` placeholder (`h-10 w-10 rounded-md bg-surface-hover`) with `<img>` using URL: `https://i.ytimg.com/vi/{youtube_id}/hqdefault.jpg`
- `object-cover`, same `h-10 w-10 rounded-md` sizing
- `onError` fallback: revert to the gray placeholder div if image fails to load

---

## Server Routes

No new server routes. Uses existing `POST /internal/songs/preview` via `previewSong` server function in `packages/web/src/lib/songs.ts`.

---

## Acceptance Criteria

- [ ] Pasting a YouTube URL into Block Song modal auto-fetches and fills the title field
- [ ] A thumbnail preview image is shown in the modal after successful fetch
- [ ] Title field remains editable after auto-fill
- [ ] Entering a raw 11-char YouTube ID also triggers the preview fetch
- [ ] An inline error appears under the URL field if the fetch fails
- [ ] Clearing the URL field resets title, thumbnail, and error state
- [ ] Each row in the blocked songs list shows the YouTube thumbnail (not a gray box)
- [ ] Thumbnail in the list falls back to gray placeholder if image load fails
- [ ] No new server routes added — reuses existing `previewSong` server function
