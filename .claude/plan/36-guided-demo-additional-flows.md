# Guided Demo: Additional Flows Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** Add 5 new guided demo flows (Flag a Song, Browse History, Admin Flagged Songs, Admin Blacklist & Genres, Now Playing Controls) to the existing Driver.js-based tour system, expanding from 3 to 8 total flows.

**Architecture:** Extends the existing guided demo infrastructure (Driver.js highlighting, React context flow engine, flow picker modal). New flows require adding `data-demo-target` attributes to untouched components, extending the shared constants/types, adding flow step definitions, and updating the flow picker icon map. No new libraries or architectural changes needed.

**Tech Stack:** Driver.js (existing), React Context (existing), Tailwind v4 (existing), lucide-react (existing icons)

---

### Task 1: Add new flow IDs to shared constants and types

**Files:**
- Modify: `packages/shared/src/constants.ts`
- Modify: `packages/shared/src/types.ts`

**Step 1: Add 5 new flow IDs to GUIDED_DEMO_FLOWS constant**

In `packages/shared/src/constants.ts`, find the `GUIDED_DEMO_FLOWS` object and add the 5 new entries:

```typescript
export const GUIDED_DEMO_FLOWS = {
  SUBMIT_SONG: "submit-song",
  VOTE_ON_SONGS: "vote-on-songs",
  EXPLORE_LEADERBOARD: "explore-leaderboard",
  FLAG_A_SONG: "flag-a-song",
  BROWSE_HISTORY: "browse-history",
  ADMIN_FLAGGED_SONGS: "admin-flagged-songs",
  ADMIN_BLACKLIST_GENRES: "admin-blacklist-genres",
  NOW_PLAYING_CONTROLS: "now-playing-controls",
} as const;
```

**Step 2: Verify `GuidedDemoFlowId` type auto-derives**

The type in `packages/shared/src/types.ts` already uses `typeof import("./constants.js").GUIDED_DEMO_FLOWS[keyof typeof import("./constants.js").GUIDED_DEMO_FLOWS]` — no change needed. But verify it picks up the new keys.

**Step 3: Type-check**

Run: `pnpm -r typecheck`
Expected: No errors

**Step 4: Commit**

```bash
git add packages/shared/src/constants.ts
git commit -m "feat: add 5 new guided demo flow IDs to shared constants"
```

---

### Task 2: Add `data-demo-target` attributes to NowPlayingBar

**Files:**
- Modify: `packages/web/src/components/NowPlayingBar.tsx`

The NowPlayingBar already has `data-demo-target="now-playing-bar"` on the outer container. Add targets to sub-sections.

**Step 1: Add target to left song info section**

At `NowPlayingBar.tsx:105`, change:

```typescript
// OLD:
<div className="flex w-[300px] items-center gap-3.5 overflow-hidden">

// NEW:
<div data-demo-target="now-playing-info" className="flex w-[300px] items-center gap-3.5 overflow-hidden">
```

**Step 2: Add target to play/pause button**

At `NowPlayingBar.tsx:146`, change:

```typescript
// OLD:
<button
  type="button"
  onClick={song ? handlePlayPause : undefined}
  disabled={!song}
  className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-green-accent transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-30"
  aria-label={isIdle ? "Play" : "Live stream"}
>

// NEW:
<button
  type="button"
  data-demo-target="now-playing-play-button"
  onClick={song ? handlePlayPause : undefined}
  disabled={!song}
  className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-green-accent transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-30"
  aria-label={isIdle ? "Play" : "Live stream"}
>
```

**Step 3: Add target to progress bar section**

At `NowPlayingBar.tsx:162`, change:

```typescript
// OLD:
<div className="flex items-center gap-2">

// NEW:
<div data-demo-target="now-playing-progress" className="flex items-center gap-2">
```

**Step 4: Add target to volume control section**

At `NowPlayingBar.tsx:208`, change:

```typescript
// OLD:
<div className="flex items-center gap-2">

// NEW:
<div data-demo-target="now-playing-volume" className="flex items-center gap-2">
```

Note: There are two `<div className="flex items-center gap-2">` elements. The one at line 208 is inside the right section (w-[300px]) and contains the mute button + volume slider. Target that one specifically.

**Step 5: Type-check**

Run: `pnpm -r typecheck`
Expected: No errors

**Step 6: Commit**

```bash
git add packages/web/src/components/NowPlayingBar.tsx
git commit -m "feat: add data-demo-target attributes to NowPlayingBar sub-sections"
```

---

### Task 3: Add `data-demo-target` attributes to FlagButton and FlagModal

**Files:**
- Modify: `packages/web/src/components/FlagButton.tsx`
- Modify: `packages/web/src/components/FlagModal.tsx`

**Step 1: Add target to FlagButton's interactive button**

In `FlagButton.tsx:55`, the non-disabled flag button. Change:

```typescript
// OLD:
<button
  type="button"
  onClick={() => setShowModal(true)}
  className={`flex cursor-pointer items-center justify-center rounded p-2 ${flagIconVariants[variant]}`}
  aria-label={userFlagged ? "Remove flag from song" : "Flag song as inappropriate"}
>

// NEW:
<button
  type="button"
  data-demo-target="flag-button"
  onClick={() => setShowModal(true)}
  className={`flex cursor-pointer items-center justify-center rounded p-2 ${flagIconVariants[variant]}`}
  aria-label={userFlagged ? "Remove flag from song" : "Flag song as inappropriate"}
>
```

**Step 2: Add target to FlagModal container**

In `FlagModal.tsx:14`, change:

```typescript
// OLD:
<div className="flex flex-col gap-5 rounded-xl bg-surface-elevated p-6">

// NEW:
<div data-demo-target="flag-modal" className="flex flex-col gap-5 rounded-xl bg-surface-elevated p-6">
```

**Step 3: Add target to FlagModal textarea**

In `FlagModal.tsx:21`, change:

```typescript
// OLD:
<textarea
  value={reason}
  onChange={(e) => setReason(e.target.value)}
  placeholder="Reason (optional)"

// NEW:
<textarea
  data-demo-target="flag-modal-reason"
  value={reason}
  onChange={(e) => setReason(e.target.value)}
  placeholder="Reason (optional)"
```

**Step 4: Add target to FlagModal confirm button**

In `FlagModal.tsx:37`, change:

```typescript
// OLD:
<button
  type="button"
  onClick={() => onConfirm(reason.trim() || undefined)}
  className="cursor-pointer rounded-lg bg-red-accent px-4 py-2 text-sm font-semibold text-text-primary transition-all duration-200 hover:brightness-110"
>
  Flag Song
</button>

// NEW:
<button
  type="button"
  data-demo-target="flag-modal-confirm"
  onClick={() => onConfirm(reason.trim() || undefined)}
  className="cursor-pointer rounded-lg bg-red-accent px-4 py-2 text-sm font-semibold text-text-primary transition-all duration-200 hover:brightness-110"
>
  Flag Song
</button>
```

**Step 5: Type-check**

Run: `pnpm -r typecheck`
Expected: No errors

**Step 6: Commit**

```bash
git add packages/web/src/components/FlagButton.tsx packages/web/src/components/FlagModal.tsx
git commit -m "feat: add data-demo-target attributes to FlagButton and FlagModal"
```

---

### Task 4: Add `data-demo-target` attributes to History page

**Files:**
- Modify: `packages/web/src/routes/_app/history.tsx`

**Step 1: Add target to DateList container**

In `history.tsx:68`, the DateList component's main container (when dates exist). Change:

```typescript
// OLD:
<div className="flex w-full shrink-0 flex-col overflow-hidden rounded-xl bg-surface p-4 md:w-64 md:p-6">

// NEW:
<div data-demo-target="history-date-list" className="flex w-full shrink-0 flex-col overflow-hidden rounded-xl bg-surface p-4 md:w-64 md:p-6">
```

**Step 2: Add target to first DateItem**

In `history.tsx:95`, the DateItem button. Add a dynamic attribute based on whether it's the first item. The simplest approach: pass an `index` prop to DateItem. However, to keep changes minimal, add `data-demo-target` to the first date entry only.

Update the `DateList` component's map to pass an index:

```typescript
// OLD:
{dates.map((entry) => (
  <DateItem
    key={entry.date}
    entry={entry}
    isActive={selectedDate === entry.date}
    onSelect={onSelect}
  />
))}

// NEW:
{dates.map((entry, index) => (
  <DateItem
    key={entry.date}
    entry={entry}
    isActive={selectedDate === entry.date}
    onSelect={onSelect}
    isFirst={index === 0}
  />
))}
```

Update the `DateItemProps` interface and button:

```typescript
// OLD:
interface DateItemProps {
  entry: HistoryDate;
  isActive: boolean;
  onSelect: (date: string) => void;
}

function DateItem({ entry, isActive, onSelect }: DateItemProps): ReactNode {
  const variant = isActive ? "active" : "inactive";
  return (
    <button
      type="button"
      onClick={() => onSelect(entry.date)}
      className={`flex shrink-0 cursor-pointer flex-col gap-0.5 rounded-lg px-3 py-2.5 text-left transition-colors duration-200 md:w-full ${dateItemVariants[variant]}`}
    >

// NEW:
interface DateItemProps {
  entry: HistoryDate;
  isActive: boolean;
  onSelect: (date: string) => void;
  isFirst?: boolean;
}

function DateItem({ entry, isActive, onSelect, isFirst = false }: DateItemProps): ReactNode {
  const variant = isActive ? "active" : "inactive";
  return (
    <button
      type="button"
      data-demo-target={isFirst ? "history-date-item" : undefined}
      onClick={() => onSelect(entry.date)}
      className={`flex shrink-0 cursor-pointer flex-col gap-0.5 rounded-lg px-3 py-2.5 text-left transition-colors duration-200 md:w-full ${dateItemVariants[variant]}`}
    >
```

**Step 3: Add target to SnapshotPanel container**

In `history.tsx:125`, the SnapshotPanel's outer div. Change:

```typescript
// OLD:
<div className="flex flex-1 flex-col overflow-hidden rounded-xl bg-surface p-6">

// NEW:
<div data-demo-target="history-snapshot" className="flex flex-1 flex-col overflow-hidden rounded-xl bg-surface p-6">
```

**Step 4: Type-check**

Run: `pnpm -r typecheck`
Expected: No errors

**Step 5: Commit**

```bash
git add packages/web/src/routes/_app/history.tsx
git commit -m "feat: add data-demo-target attributes to History page"
```

---

### Task 5: Add `data-demo-target` attributes to Admin Flagged page

**Files:**
- Modify: `packages/web/src/routes/_app/admin/flagged.tsx`

**Step 1: Add target to Toolbar container**

In `flagged.tsx:61`, the Toolbar's outer div. Change:

```typescript
// OLD:
<div className="flex min-h-14 flex-wrap items-center gap-3 rounded-xl bg-surface-elevated px-4 py-3">

// NEW:
<div data-demo-target="flagged-toolbar" className="flex min-h-14 flex-wrap items-center gap-3 rounded-xl bg-surface-elevated px-4 py-3">
```

**Step 2: Add target to Suspended section**

In `flagged.tsx:484`, the Suspended section container. Change:

```typescript
// OLD:
<div className="flex flex-1 flex-col gap-3 overflow-hidden rounded-xl bg-surface p-6">
  <div className="flex items-center gap-2">
    <h2 className="font-jakarta text-lg font-bold text-text-primary">Suspended</h2>

// NEW:
<div data-demo-target="flagged-suspended" className="flex flex-1 flex-col gap-3 overflow-hidden rounded-xl bg-surface p-6">
  <div className="flex items-center gap-2">
    <h2 className="font-jakarta text-lg font-bold text-text-primary">Suspended</h2>
```

**Step 3: Add target to Under Watch section**

In `flagged.tsx:513`, the Under Watch section container. Change:

```typescript
// OLD:
<div className="flex flex-col gap-3 overflow-hidden rounded-xl bg-surface p-6">
  <div className="flex items-center gap-2">
    <h2 className="font-jakarta text-lg font-bold text-text-primary">Under Watch</h2>

// NEW:
<div data-demo-target="flagged-under-watch" className="flex flex-col gap-3 overflow-hidden rounded-xl bg-surface p-6">
  <div className="flex items-center gap-2">
    <h2 className="font-jakarta text-lg font-bold text-text-primary">Under Watch</h2>
```

**Step 4: Add target to FlaggedSongRow actions div**

In `flagged.tsx:285`, the actions div of FlaggedSongRow. Change:

```typescript
// OLD:
<div className="flex shrink-0 flex-wrap items-center gap-2">

// NEW:
<div data-demo-target="flagged-song-actions" className="flex shrink-0 flex-wrap items-center gap-2">
```

Note: This will apply to every FlaggedSongRow. The guided demo will target the first matching element via CSS selector `[data-demo-target="flagged-song-actions"]`, which Driver.js resolves to the first match in DOM order.

**Step 5: Type-check**

Run: `pnpm -r typecheck`
Expected: No errors

**Step 6: Commit**

```bash
git add packages/web/src/routes/_app/admin/flagged.tsx
git commit -m "feat: add data-demo-target attributes to Admin Flagged page"
```

---

### Task 6: Add `data-demo-target` attributes to Admin Blacklist page

**Files:**
- Modify: `packages/web/src/routes/_app/admin/blacklist.tsx`

**Step 1: Add target to "Block Song" header button**

In `blacklist.tsx:358`, the Block Song button. Change:

```typescript
// OLD:
<button
  type="button"
  onClick={() => setShowModal(true)}
  className="flex cursor-pointer items-center gap-2 self-start rounded-lg bg-red-accent px-4 py-2.5 text-[13px] font-semibold text-text-primary transition-all duration-200 hover:brightness-110 sm:self-auto"
>

// NEW:
<button
  type="button"
  data-demo-target="blacklist-block-button"
  onClick={() => setShowModal(true)}
  className="flex cursor-pointer items-center gap-2 self-start rounded-lg bg-red-accent px-4 py-2.5 text-[13px] font-semibold text-text-primary transition-all duration-200 hover:brightness-110 sm:self-auto"
>
```

**Step 2: Add target to Blocked Songs panel**

In `blacklist.tsx:371`, the Blocked Songs panel. Change:

```typescript
// OLD:
<div className="flex flex-col gap-3 rounded-xl bg-surface p-6 lg:flex-1 lg:overflow-hidden">
  <h2 className="font-jakarta text-lg font-bold text-text-primary">Blocked Songs</h2>

// NEW:
<div data-demo-target="blacklist-songs-panel" className="flex flex-col gap-3 rounded-xl bg-surface p-6 lg:flex-1 lg:overflow-hidden">
  <h2 className="font-jakarta text-lg font-bold text-text-primary">Blocked Songs</h2>
```

**Step 3: Add target to Genre Control panel**

In `blacklist.tsx:416`, the genre panel. Change:

```typescript
// OLD:
<div className="flex w-full shrink-0 flex-col gap-5 rounded-xl bg-surface p-6 lg:w-[420px] lg:overflow-hidden">

// NEW:
<div data-demo-target="blacklist-genres-panel" className="flex w-full shrink-0 flex-col gap-5 rounded-xl bg-surface p-6 lg:w-[420px] lg:overflow-hidden">
```

**Step 4: Add target to Allowed Genres section**

In `blacklist.tsx:438`, the allowed genres section. Change:

```typescript
// OLD:
<div className="flex flex-col gap-2.5">
  <span className="text-[13px] font-semibold text-text-secondary">Allowed Genres</span>

// NEW:
<div data-demo-target="blacklist-allowed-genres" className="flex flex-col gap-2.5">
  <span className="text-[13px] font-semibold text-text-secondary">Allowed Genres</span>
```

**Step 5: Type-check**

Run: `pnpm -r typecheck`
Expected: No errors

**Step 6: Commit**

```bash
git add packages/web/src/routes/_app/admin/blacklist.tsx
git commit -m "feat: add data-demo-target attributes to Admin Blacklist page"
```

---

### Task 7: Add 5 new flow definitions to guided-demo-flows.ts

**Files:**
- Modify: `packages/web/src/lib/guided-demo-flows.ts`

**Step 1: Add the 5 new flow definitions**

Append to the `GUIDED_FLOWS` array in `packages/web/src/lib/guided-demo-flows.ts`, after the existing `EXPLORE_LEADERBOARD` flow object (before the closing `];`):

```typescript
  {
    id: GUIDED_DEMO_FLOWS.FLAG_A_SONG,
    name: "Flag a Song",
    description: "Learn how to report inappropriate songs",
    icon: "flag",
    steps: [
      {
        target: '[data-demo-target="playlist-queue"]',
        title: "The Playlist Queue",
        description:
          "Songs in the queue can be flagged if you find them inappropriate. Let's walk through how flagging works.",
        side: "top",
        route: "/",
      },
      {
        target: '[data-demo-target="flag-button"]',
        title: "Flag Button",
        description:
          "Click the flag icon on any song (except your own) to report it. You can also remove your flag by clicking again.",
        side: "left",
        route: "/",
        allowInteraction: true,
      },
      {
        target: '[data-demo-target="flag-modal"]',
        title: "Provide a Reason",
        description:
          "Optionally describe why you're flagging this song. After 5 flags from different users, the song is automatically suspended for admin review.",
        side: "right",
        route: "/",
      },
      {
        target: '[data-demo-target="playlist-queue"]',
        title: "Flagging Complete",
        description:
          "Your flag is recorded. Admins can review flagged songs and decide to reinstate or permanently remove them.",
        side: "top",
        route: "/",
      },
    ],
  },
  {
    id: GUIDED_DEMO_FLOWS.BROWSE_HISTORY,
    name: "Browse History",
    description: "Explore past daily playlists and archived songs",
    icon: "clock",
    steps: [
      {
        target: '[data-demo-target="nav-history"]',
        title: "Navigate to History",
        description:
          "Click on History in the sidebar to browse archived playlists from past days.",
        side: "right",
        route: "/",
        allowInteraction: true,
      },
      {
        target: '[data-demo-target="history-date-list"]',
        title: "Past Dates",
        description:
          "Each date represents a day's playlist. You can see how many songs were added and the top song for each day.",
        side: "right",
        route: "/history",
      },
      {
        target: '[data-demo-target="history-date-item"]',
        title: "Select a Date",
        description:
          "Click any date to load that day's playlist snapshot. The song list will appear on the right.",
        side: "right",
        route: "/history",
        allowInteraction: true,
      },
      {
        target: '[data-demo-target="history-snapshot"]',
        title: "Playlist Archive",
        description:
          "Here's the archived playlist for that day — songs are ranked by votes. You can see who added each song and how many votes it received.",
        side: "left",
        route: "/history",
      },
    ],
  },
  {
    id: GUIDED_DEMO_FLOWS.ADMIN_FLAGGED_SONGS,
    name: "Admin: Review Flagged",
    description: "Manage flagged songs as an admin",
    icon: "shield-alert",
    steps: [
      {
        target: '[data-demo-target="nav-flagged"]',
        title: "Navigate to Flagged Songs",
        description:
          "Click Flagged in the sidebar to review songs that users have reported.",
        side: "right",
        route: "/",
        allowInteraction: true,
      },
      {
        target: '[data-demo-target="flagged-suspended"]',
        title: "Suspended Songs",
        description:
          "Songs with 5 or more flags are automatically suspended and removed from the playlist. Review them here to decide their fate.",
        side: "bottom",
        route: "/admin/flagged",
      },
      {
        target: '[data-demo-target="flagged-under-watch"]',
        title: "Under Watch",
        description:
          "Songs with fewer than 5 flags are monitored here. Keep an eye on them — they may need action before reaching the threshold.",
        side: "top",
        route: "/admin/flagged",
      },
      {
        target: '[data-demo-target="flagged-song-actions"]',
        title: "Take Action",
        description:
          "For each song, you can expand to see who flagged it and why, reinstate it (clear flags), or permanently remove it.",
        side: "left",
        route: "/admin/flagged",
      },
      {
        target: '[data-demo-target="flagged-toolbar"]',
        title: "Bulk Operations",
        description:
          "Use the toolbar to filter by flag count or date range. Select multiple songs with checkboxes for bulk reinstate or remove actions.",
        side: "bottom",
        route: "/admin/flagged",
      },
    ],
  },
  {
    id: GUIDED_DEMO_FLOWS.ADMIN_BLACKLIST_GENRES,
    name: "Admin: Blacklist & Genres",
    description: "Block songs and control allowed genres",
    icon: "ban",
    steps: [
      {
        target: '[data-demo-target="nav-blacklist"]',
        title: "Navigate to Blacklist",
        description:
          "Click Blacklist in the sidebar to manage permanently blocked songs and genre restrictions.",
        side: "right",
        route: "/",
        allowInteraction: true,
      },
      {
        target: '[data-demo-target="blacklist-block-button"]',
        title: "Block a Song",
        description:
          "Click this button to permanently block a song by YouTube URL or ID. Blocked songs can never be added to the playlist again.",
        side: "bottom",
        route: "/admin/blacklist",
      },
      {
        target: '[data-demo-target="blacklist-songs-panel"]',
        title: "Blocked Songs",
        description:
          "All permanently blocked songs appear here. Click the X button to unblock a song if you change your mind.",
        side: "right",
        route: "/admin/blacklist",
      },
      {
        target: '[data-demo-target="blacklist-genres-panel"]',
        title: "Genre Control",
        description:
          "Toggle genres on or off. When a genre is blocked, no songs of that genre can be added to the playlist.",
        side: "left",
        route: "/admin/blacklist",
        allowInteraction: true,
      },
      {
        target: '[data-demo-target="blacklist-allowed-genres"]',
        title: "Allowed Genres",
        description:
          "This shows which genres are currently allowed. Users can only add songs that match these genres.",
        side: "top",
        route: "/admin/blacklist",
      },
    ],
  },
  {
    id: GUIDED_DEMO_FLOWS.NOW_PLAYING_CONTROLS,
    name: "Now Playing Controls",
    description: "Master the audio player and live stream",
    icon: "headphones",
    steps: [
      {
        target: '[data-demo-target="now-playing-bar"]',
        title: "The Now Playing Bar",
        description:
          "This fixed bar at the bottom shows the currently playing song and gives you full control over playback.",
        side: "top",
        route: "/",
      },
      {
        target: '[data-demo-target="now-playing-info"]',
        title: "Song Info",
        description:
          "See the thumbnail, title, and who added the current song. This updates in real-time as songs change.",
        side: "top",
        route: "/",
      },
      {
        target: '[data-demo-target="now-playing-play-button"]',
        title: "Play / Pause",
        description:
          "Click to start listening to the live audio stream. The button shows the current state: playing, paused, or buffering.",
        side: "top",
        route: "/",
        allowInteraction: true,
      },
      {
        target: '[data-demo-target="now-playing-progress"]',
        title: "Progress Bar",
        description:
          "Track how far into the current song you are. The green bar fills as the song plays, with timestamps on each side.",
        side: "top",
        route: "/",
      },
      {
        target: '[data-demo-target="now-playing-volume"]',
        title: "Volume Controls",
        description:
          "Click the speaker icon to mute/unmute, or drag the slider to adjust volume. Your preference is saved for next time.",
        side: "top",
        route: "/",
        allowInteraction: true,
      },
    ],
  },
```

**Step 2: Type-check**

Run: `pnpm -r typecheck`
Expected: No errors

**Step 3: Commit**

```bash
git add packages/web/src/lib/guided-demo-flows.ts
git commit -m "feat: add 5 new guided demo flow definitions"
```

---

### Task 8: Update FlowPicker icon mapping for new flows

**Files:**
- Modify: `packages/web/src/components/GuidedDemoFlowPicker.tsx`

**Step 1: Add new icon imports and mapping entries**

In `GuidedDemoFlowPicker.tsx`, update the imports and `FLOW_ICONS` map:

```typescript
// OLD:
import { Music, ThumbsUp, Trophy } from "lucide-react";

const FLOW_ICONS: Record<string, ComponentType<{ size: number; className?: string }>> = {
  music: Music,
  "thumbs-up": ThumbsUp,
  trophy: Trophy,
};

// NEW:
import { Ban, Clock, Flag, Headphones, Music, ShieldAlert, ThumbsUp, Trophy } from "lucide-react";

const FLOW_ICONS: Record<string, ComponentType<{ size: number; className?: string }>> = {
  music: Music,
  "thumbs-up": ThumbsUp,
  trophy: Trophy,
  flag: Flag,
  clock: Clock,
  "shield-alert": ShieldAlert,
  ban: Ban,
  headphones: Headphones,
};
```

**Step 2: Add scrolling to the flow list**

With 8 flows, the picker modal may overflow on smaller screens. Add `max-h-[60vh] overflow-y-auto` to the flow list container:

```typescript
// OLD:
<div className="flex flex-col gap-2">

// NEW:
<div className="flex max-h-[60vh] flex-col gap-2 overflow-y-auto">
```

**Step 3: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 4: Commit**

```bash
git add packages/web/src/components/GuidedDemoFlowPicker.tsx
git commit -m "feat: update flow picker with new icons and scrollable layout"
```

---

### Task 9: Final verification — type-check, lint, and visual spot-check

**Files:**
- No new changes expected (fix-up only if needed)

**Step 1: Full type-check**

Run: `pnpm -r typecheck`
Expected: No errors

**Step 2: Full lint**

Run: `pnpm lint`
Expected: No errors. If lint errors appear, run `pnpm lint:fix` and verify.

**Step 3: Verify all `data-demo-target` attributes are present**

Run a grep to confirm all expected targets exist:

```bash
grep -r "data-demo-target" packages/web/src --include="*.tsx" | grep -oP 'data-demo-target="[^"]+"' | sort -u
```

Expected list should include all of these:
```
data-demo-target="add-song-button"
data-demo-target="add-song-section"
data-demo-target="blacklist-allowed-genres"
data-demo-target="blacklist-block-button"
data-demo-target="blacklist-genres-panel"
data-demo-target="blacklist-songs-panel"
data-demo-target="flag-button"
data-demo-target="flag-modal"
data-demo-target="flag-modal-confirm"
data-demo-target="flag-modal-reason"
data-demo-target="flagged-song-actions"
data-demo-target="flagged-suspended"
data-demo-target="flagged-toolbar"
data-demo-target="flagged-under-watch"
data-demo-target="history-date-item"
data-demo-target="history-date-list"
data-demo-target="history-snapshot"
data-demo-target="leaderboard-achievements"
data-demo-target="leaderboard-rankings"
data-demo-target="leaderboard-tabs"
data-demo-target="now-playing-bar"
data-demo-target="now-playing-info"
data-demo-target="now-playing-play-button"
data-demo-target="now-playing-progress"
data-demo-target="now-playing-volume"
data-demo-target="playlist-queue"
data-demo-target="stats-row"
data-demo-target="youtube-url-input"
```

Plus dynamic ones: `vote-button-${rank}`, `nav-${item.label.toLowerCase()}`

**Step 4: Commit (if any fixes were needed)**

```bash
git add -u
git commit -m "fix: address type-check and lint issues for guided demo flows"
```

---

## File Summary

| Action | File | Purpose |
|--------|------|---------|
| Modify | `packages/shared/src/constants.ts` | Add 5 new flow IDs |
| Modify | `packages/web/src/components/NowPlayingBar.tsx` | Add 4 `data-demo-target` attrs |
| Modify | `packages/web/src/components/FlagButton.tsx` | Add `data-demo-target` to flag button |
| Modify | `packages/web/src/components/FlagModal.tsx` | Add 3 `data-demo-target` attrs |
| Modify | `packages/web/src/routes/_app/history.tsx` | Add 3 `data-demo-target` attrs |
| Modify | `packages/web/src/routes/_app/admin/flagged.tsx` | Add 4 `data-demo-target` attrs |
| Modify | `packages/web/src/routes/_app/admin/blacklist.tsx` | Add 4 `data-demo-target` attrs |
| Modify | `packages/web/src/lib/guided-demo-flows.ts` | Add 5 new flow definitions |
| Modify | `packages/web/src/components/GuidedDemoFlowPicker.tsx` | Add 5 new icon mappings + scroll |
