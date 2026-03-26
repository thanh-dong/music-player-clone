# Task 43 — Admin Binary Updates (yt-dlp & FFmpeg)

**Phase:** 6 — Admin Controls
**Depends on:** —
**Blocks:** —
**Branch:** `feat/43-admin-binary-updates`

---

## Goal

Add a "System Binaries" section to the admin settings page that allows admins to check installed yt-dlp and FFmpeg versions, check for available updates via GitHub releases API, and update binaries in-place. Both binaries are downloaded from GitHub releases (same approach as the Dockerfile). Playback is stopped before any update. All routes reuse the existing admin middleware for authentication/authorization.

---

## Server Routes

All under `/admin/binaries/*`, protected by existing admin middleware (`x-internal-secret` + session + `is_admin`).

### `GET /admin/binaries/status`

Returns current installed versions of both binaries.

- Runs `yt-dlp --version` and `ffmpeg -version` via `Bun.spawn()`
- Parses version strings from stdout
- Returns `{ success: true, data: { ytDlp: { version, path }, ffmpeg: { version, path } } }`
- If a binary is missing/fails, returns version as `null` with error message

### `POST /admin/binaries/check-updates`

Checks GitHub releases API for latest versions and compares with installed.

- yt-dlp: `https://api.github.com/repos/yt-dlp/yt-dlp/releases/latest` → `tag_name`
- FFmpeg: `https://api.github.com/repos/yt-dlp/FFmpeg-Builds/releases/latest` → `tag_name`
- Returns `{ success: true, data: { ytDlp: { current, latest, updateAvailable }, ffmpeg: { current, latest, updateAvailable } } }`

### `POST /admin/binaries/update`

Updates a specific binary. Body: `{ binary: "yt-dlp" | "ffmpeg" }`.

1. Stop current playback (reuse existing stop logic)
2. Detect architecture via `uname -m` (map to amd64/arm64)
3. Download new binary to temp file
4. Verify download (non-zero size, run `--version` on temp file)
5. Replace existing binary atomically (rename temp → final path)
6. Verify new binary works (run `--version` on final path)
7. Return `{ success: true, data: { binary, oldVersion, newVersion } }`

Download URLs (same as Dockerfile):
- yt-dlp amd64: `https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_linux`
- yt-dlp arm64: `https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_linux_aarch64`
- FFmpeg amd64: `https://github.com/yt-dlp/FFmpeg-Builds/releases/latest/download/ffmpeg-master-latest-linux64-gpl.tar.xz`
- FFmpeg arm64: `https://github.com/yt-dlp/FFmpeg-Builds/releases/latest/download/ffmpeg-master-latest-linuxarm64-gpl.tar.xz`

Error handling: on any failure, keep old binary, clean up temp files, return error envelope.

---

## UI: Admin Settings Page (`/admin/settings`)

Add "System Binaries" section below existing "Daily Song Limit" card.

### Layout

- Section header: "System Binaries" with subtitle "Manage yt-dlp and FFmpeg versions"
- Two sub-cards, one per binary, showing:
  - Binary name
  - Current version (from status endpoint)
  - Update status (up-to-date / version comparison / error)
  - "Update" button (only when update available)
- Single "Check for Updates" button at bottom of section
- Warning text: "During update, playback will be stopped."

### States per binary

- **Idle** — shows current version only
- **Checking** — spinner on check button
- **Update available** — shows `current → latest` with "Update" button
- **Updating** — progress text (Stopping playback → Downloading → Replacing → Verifying)
- **Success** — green check, new version displayed
- **Error** — red error message with retry option

### Server functions

- `fetchBinaryStatus()` → proxies to `GET /admin/binaries/status`
- `checkBinaryUpdates()` → proxies to `POST /admin/binaries/check-updates`
- `updateBinary({ binary })` → proxies to `POST /admin/binaries/update`

---

## Acceptance Criteria

- [ ] `GET /admin/binaries/status` returns current yt-dlp and FFmpeg versions
- [ ] `POST /admin/binaries/check-updates` compares installed vs GitHub latest
- [ ] `POST /admin/binaries/update` downloads, replaces, and verifies binary
- [ ] Playback is stopped before binary update begins
- [ ] Old binary is preserved if update fails at any step
- [ ] Temp files are cleaned up on failure
- [ ] Architecture is auto-detected (amd64/arm64)
- [ ] Admin settings page shows "System Binaries" section with version info
- [ ] "Check for Updates" button triggers version comparison
- [ ] "Update" button appears only when newer version is available
- [ ] UI shows progress states during update
- [ ] All routes gated by existing admin middleware
- [ ] FFmpeg tar.xz is properly extracted (not just downloaded as single file)
