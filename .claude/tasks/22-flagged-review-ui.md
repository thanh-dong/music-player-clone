# Task 19 — Admin: Flagged Song Review UI

**Phase:** 4 — Polish
**Depends on:** 09 (admin-pages), 07 (flagging)
**Blocks:** —

---

## Goal

Build a polished admin review interface for flagged/suspended songs. While the basic version is in task 09, this task adds richer context: flag reasons, flagger identities, and bulk actions.

---

## Enhancements Over Task 09

- Show each flagger's name (not just count)
- Show flag reasons per flagger
- Bulk actions: select multiple songs → remove all or reinstate all
- Filter: show by date range, by flag count
- Song preview: embedded YouTube thumbnail with link to watch

---

## UI: `/admin/flagged` (enhanced)

- Table with expandable rows
- Expand row → shows list of flaggers with their reasons and timestamps
- Checkbox per row for bulk selection
- Bulk action bar: "Remove Selected" | "Reinstate Selected"
- Filter bar: flag count >= N, date range

---

## Internal API Additions

#### `POST /internal/admin/flagged/detail`
- Input: `{ song_id: number }`
- Returns flaggers: `[{ display_name, avatar_url, reason, created_at }]`

#### `POST /internal/admin/flagged/bulk-resolve`
- Input: `{ song_ids: number[], action: 'remove' | 'reinstate' }`
- Runs resolve logic for each song_id
- Returns summary: `{ resolved: number, failed: number }`

---

## Acceptance Criteria

- [ ] Expanded row shows all flaggers with reasons
- [ ] Bulk select and resolve works for multiple songs
- [ ] Filter by flag count works
- [ ] Date range filter works
- [ ] `pnpm -r typecheck` passes
