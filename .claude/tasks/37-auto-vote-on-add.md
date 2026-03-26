# Task 37 — Auto-Vote on Song Addition

## Goal

When a user adds a song, automatically insert a vote for the submitter so the initial vote count is 1 instead of 0.

## Current Behavior

When a song is inserted into the `songs` table, no corresponding row is added to the `votes` table. The vote count is computed by `COUNT(DISTINCT v.user_id)` via a LEFT JOIN, so a newly added song always shows `vote_count = 0`.

The `/votes/toggle` route blocks self-voting with a 403: `"Cannot vote for your own song"`.

## Desired Behavior

- Immediately after song insertion in `addSongCore()`, insert one row into `votes` for the submitter.
- `vote_count` is naturally 1 from the first query.
- No points are awarded for the auto-vote (it is implicit, not a real vote action).
- The self-vote restriction in `/votes/toggle` remains unchanged — creators still cannot interact with the vote button on their own songs.
- No UI changes required — the creator's vote button is already disabled for their own songs.

## Approach

Insert a vote row inside `addSongCore()` right after the song row is created, before broadcasting. No schema changes, no frontend changes, no toggle route changes.

## Implementation

### `packages/server/src/lib/add-song.ts`

After the `INSERT INTO songs ... RETURNING *` statement and before `awardPoints`, insert the auto-vote:

```ts
// Auto-vote: submitter implicitly votes for their own song
db.prepare(`INSERT INTO votes (song_id, user_id) VALUES (?1, ?2)`).run(
  song.id,
  slackId,
);
```

Do **not** call `awardPoints` here — the auto-vote is not a reward trigger.

## Files to Change

| File | Change |
|---|---|
| `packages/server/src/lib/add-song.ts` | Insert auto-vote row after song insertion |

## Success Criteria

- Newly added song immediately shows `vote_count = 1`
- The vote is attributed to the submitter (`votes.user_id = song.added_by`)
- Creator's vote button remains disabled (no frontend change)
- No points are awarded for the auto-vote
- Other voters can still vote normally (count goes to 2, 3, …)
- Existing self-vote restriction in `/votes/toggle` is untouched
- All existing tests pass
