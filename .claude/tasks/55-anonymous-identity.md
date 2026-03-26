# Task 55 — Anonymous Identity (Alias + Generated Avatar)

**Phase:** 5 — Polish
**Depends on:** 54 (self-set-alias-nickname)
**Blocks:** —
**Branch:** `feature/self-set-alias-nickname` (extends current branch)

---

## Goal

Let logged-in users go fully or partially anonymous. They can set a custom alias (typed or dice-rolled as "Sleepy Raccoon 42"), and independently choose to keep their Slack avatar or replace it with a DiceBear-generated avatar seeded from their display name. All combinations are valid: real name + real avatar (default), alias + real avatar (partial), alias + generated avatar (full anonymity). The generated name is editable before saving. Changes reflect in real-time across the app (queue, leaderboard, Jamming list, radio now-playing).

---

## UI: Profile Page (`/profile`)

- **Alias input** — editable text field (already exists). Stays editable after dice roll.
- **🎲 Dice button** — next to input, rolls `unique-names-generator` (adjectives + animals + number 1–99), e.g. "Sleepy Raccoon 42". Fills input, user can edit.
- **Avatar section** — two side-by-side options:
  - "Slack Avatar" — shows real Slack photo (default, `use_generated_avatar = false`)
  - "Generated Avatar" — shows DiceBear preview seeded from current alias/name input (`use_generated_avatar = true`)
- **Save button** — saves alias + avatar preference in one request
- **Clear button** — resets alias to null and `use_generated_avatar` to false

---

## Server Routes

- `POST /internal/profile/alias` — extend to accept `use_generated_avatar: boolean`
  - Updates both `alias_name` and `use_generated_avatar` columns
  - Returns `{ alias_name, display_name, use_generated_avatar }`

---

## Database

- Migration V13: `ALTER TABLE users ADD COLUMN use_generated_avatar INTEGER NOT NULL DEFAULT 0`
- No URL stored — DiceBear URL derived client-side from `display_name` as seed

---

## Shared / Types

- `AliasUpdateResult` extended: add `use_generated_avatar: boolean`
- `AuthenticatedUser` extended: add `use_generated_avatar: boolean`
- All user-facing queries that return `avatar_url` also return `use_generated_avatar`

---

## Avatar Rendering

- New shared util `getAvatarUrl(display_name, avatar_url, use_generated_avatar): string`
  - If `use_generated_avatar = true` → DiceBear URL seeded from `display_name`
  - Else → `avatar_url` (Slack)
- Applied in: Jamming list (PageWrapper), leaderboard, profile page preview, `/auth/me` context

---

## Acceptance Criteria

- [ ] Dice button generates "Adjective Animal NN" name and fills the alias input
- [ ] Generated name is editable before saving
- [ ] Avatar section shows two selectable options with live preview
- [ ] Save persists alias + avatar preference in one request
- [ ] Clear resets both alias and generated avatar flag
- [ ] Jamming list shows generated avatar when `use_generated_avatar = true`
- [ ] Leaderboard shows generated avatar when `use_generated_avatar = true`
- [ ] Profile page preview reflects selected avatar before saving
- [ ] DiceBear avatar is deterministic — same name always produces same avatar
- [ ] `/auth/me` returns `use_generated_avatar` for client-side rendering
- [ ] Real Slack name never exposed in any API response (COALESCE already done)
