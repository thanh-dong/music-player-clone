# Add Songs to Queue from History Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** Add an "Add to Queue" button to each song row on the History page, allowing users to re-queue previously played songs using the existing `addSong` flow.

**Architecture:** The `SongRow` component in `history.tsx` gets a `+` button that calls the existing `addSong` server function with a constructed YouTube URL (`https://youtube.com/watch?v=${youtube_id}`). A `getTodayCount` query at the `SnapshotPanel` level disables all buttons when the user hits their daily limit. No backend changes needed.

**Tech Stack:** React 19, TanStack Query (`useMutation`, `useQuery`), lucide-react icons, Tailwind v4, existing `addSong` + `getTodayCount` server functions.

---

### Task 1: Add per-song mutation + button to `SongRow`

**Files:**
- Modify: `packages/web/src/routes/_app/history.tsx`

This is a pure frontend change. No tests needed for this task (no logic to unit-test; mutation behavior is tested via existing `addSong` tests). Verify manually via typecheck + lint.

---

**Step 1: Read the current file**

Read `packages/web/src/routes/_app/history.tsx` in full to understand current imports and structure before editing.

---

**Step 2: Update imports**

Add the required imports at the top of `history.tsx`. The file currently imports from `lucide-react` (`Music` only) and from `../../lib/history.js`. Add:

```typescript
// Add to existing lucide-react import:
import { Check, Loader2, Music, Plus } from "lucide-react";

// Add new lib imports:
import { addSong, getTodayCount } from "../../lib/songs.js";
import { useMutation, useQuery } from "@tanstack/react-query";
import type { Song, TodayCount } from "@music-player/shared";
import { DAILY_SONG_LIMIT } from "@music-player/shared";
```

> Note: `DAILY_SONG_LIMIT` is already in `packages/shared/src/constants.ts`. Verify it exists before adding the import — if not, skip that import and use the value from the `todayCount.limit` field only.

---

**Step 3: Lift `getTodayCount` query into `SnapshotPanel`**

`SnapshotPanel` renders all `SongRow`s. Add the daily limit query here and pass `isAtLimit` down as a prop so all rows share one query instead of N queries.

Replace the current `SnapshotPanel` component with:

```tsx
interface SnapshotPanelProps {
  date: string;
}

function SnapshotPanel({ date }: SnapshotPanelProps): ReactNode {
  const { data: snapshot } = useSuspenseQuery({
    queryKey: ["history", "snapshot", date],
    queryFn: () => fetchHistorySnapshot({ data: { date } }),
    staleTime: Number.POSITIVE_INFINITY,
  });

  const { data: todayCount } = useQuery<TodayCount>({
    queryKey: ["songs", "today-count"],
    queryFn: () => getTodayCount(),
    staleTime: 30_000,
  });

  const currentLimit = todayCount?.limit ?? DAILY_SONG_LIMIT;
  const isAtLimit = currentLimit > 0 && (todayCount?.count ?? 0) >= currentLimit;

  if (!snapshot) return null;

  return (
    <div className="flex flex-1 flex-col overflow-hidden rounded-xl bg-surface p-6">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="font-jakarta text-lg font-bold text-text-primary">{snapshot.date}</h2>
        <span className="text-[13px] text-text-secondary">
          {snapshot.songs.length} {snapshot.songs.length === 1 ? "song" : "songs"}
        </span>
      </div>
      {snapshot.songs.length === 0 ? (
        <p className="py-8 text-center text-sm text-text-muted">No songs archived for this date</p>
      ) : (
        <div className="flex flex-col gap-1.5 overflow-y-auto">
          {snapshot.songs.map((song) => (
            <SongRow key={song.youtube_id} song={song} isAtLimit={isAtLimit} />
          ))}
        </div>
      )}
    </div>
  );
}
```

> Note: `useQuery` (not `useSuspenseQuery`) is used for `getTodayCount` so the panel still renders even if the count fetch is loading. The button will be enabled until the limit is confirmed.

---

**Step 4: Update `SongRowProps` interface**

```typescript
interface SongRowProps {
  song: HistorySnapshot["songs"][number];
  isAtLimit: boolean;
}
```

---

**Step 5: Rewrite `SongRow` with the add button**

```tsx
function SongRow({ song, isAtLimit }: SongRowProps): ReactNode {
  const rankColor = RANK_COLORS[song.rank] ?? "text-text-muted";
  const [showSuccess, setShowSuccess] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: () =>
      addSong({ data: { youtube_url: `https://youtube.com/watch?v=${song.youtube_id}` } }),
    onSuccess: () => {
      setAddError(null);
      setShowSuccess(true);
      setTimeout(() => setShowSuccess(false), 2000);
    },
    onError: (err: unknown) => {
      const message =
        err instanceof Error ? err.message : "Failed to add song";
      setAddError(message);
    },
  });

  const isButtonDisabled = mutation.isPending || isAtLimit;

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-3 rounded-lg bg-surface-elevated px-4 py-2.5">
        <span className={`w-8 font-mono text-base font-bold ${rankColor}`}>#{song.rank}</span>
        {song.thumbnail_url ? (
          <img src={song.thumbnail_url} alt={song.title} className="h-10 w-10 rounded object-cover" />
        ) : (
          <div className="flex h-10 w-10 items-center justify-center rounded bg-surface-hover">
            <Music size={16} className="text-text-muted" />
          </div>
        )}
        <div className="flex flex-1 flex-col gap-0.5 overflow-hidden">
          <span className="truncate text-sm font-semibold text-text-primary">{song.title}</span>
          <span className="text-[11px] text-text-secondary">Added by {song.added_by_name}</span>
        </div>
        <div className="flex flex-col items-end gap-0.5">
          <span className="font-mono text-sm font-bold text-text-primary">{song.vote_count}</span>
          <span className="text-[10px] text-text-muted">
            {song.vote_count === 1 ? "vote" : "votes"}
          </span>
        </div>
        <button
          type="button"
          onClick={() => {
            setAddError(null);
            mutation.mutate();
          }}
          disabled={isButtonDisabled}
          title={isAtLimit ? "Daily limit reached" : "Add to queue"}
          className="ml-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-surface-hover text-text-secondary transition-colors hover:bg-white/10 hover:text-text-primary disabled:cursor-not-allowed disabled:opacity-40"
        >
          {mutation.isPending ? (
            <Loader2 size={14} className="animate-spin" />
          ) : showSuccess ? (
            <Check size={14} className="text-green-accent" />
          ) : (
            <Plus size={14} />
          )}
        </button>
      </div>
      {addError && (
        <p className="px-4 text-xs text-red-accent">{addError}</p>
      )}
    </div>
  );
}
```

---

**Step 6: Verify `DAILY_SONG_LIMIT` exists in shared constants**

Run:
```bash
grep -n "DAILY_SONG_LIMIT" packages/shared/src/constants.ts
```

If not found, replace the `isAtLimit` calculation in `SnapshotPanel` with:
```typescript
const currentLimit = todayCount?.limit ?? 5;
```
And remove the `DAILY_SONG_LIMIT` import.

---

**Step 7: Type-check and lint**

Run:
```bash
pnpm -r typecheck && pnpm lint
```

Expected: No errors. Fix any issues before proceeding.

Common issues to watch for:
- `useMutation` import — make sure it's from `@tanstack/react-query` (already used in `AddSongSection.tsx`)
- `TodayCount` type — imported from `@music-player/shared`
- `useState` is already imported; confirm it's in the import list

---

**Step 8: Lint fix if needed**

```bash
pnpm lint:fix
```

---

**Step 9: Commit**

```bash
git add packages/web/src/routes/_app/history.tsx
git commit -m "feat: add 'Add to Queue' button to history song rows"
```

---

## Verification Checklist

After implementation, manually verify:

- [ ] History page loads without errors
- [ ] Each song row shows a `+` button on the right
- [ ] Clicking `+` shows a spinner, then a checkmark on success
- [ ] Checkmark resets to `+` after ~2 seconds
- [ ] If the song is already in today's queue, error text appears below the row
- [ ] If user is at daily limit, all `+` buttons are disabled (greyed out, cursor-not-allowed)
- [ ] Hovering disabled button shows tooltip "Daily limit reached"
- [ ] No TypeScript errors, no lint errors
- [ ] Existing history page layout unchanged (dates list, snapshot panel, date switching)
