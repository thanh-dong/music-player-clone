# Rich Text Description for Feature Requests — Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** Replace the plain-text description `<textarea>` in Feature Requests with a GitHub-style Markdown editor (Write/Preview tabs + toolbar), so users can format descriptions with bold, italic, lists, code, and links.

**Architecture:** Store raw Markdown in the existing `description TEXT` column (no schema migration needed — Markdown is just text). On the web client, use `@uiw/react-md-editor` for editing and `@uiw/react-markdown-preview` (bundled with it) for rendering. Sanitize rendered HTML client-side via the library's built-in `rehype-sanitize` plugin. Increase `FEATURE_REQUEST_DESCRIPTION_MAX` from 500 → 2000 to accommodate Markdown syntax overhead. The server stays a dumb pipe — it stores and returns the Markdown string as-is.

**Tech Stack:** `@uiw/react-md-editor` (editing), `react-markdown` + `rehype-sanitize` (display rendering), Tailwind v4 (styling overrides), Zod (validation), existing Hono + bun:sqlite server

**GitHub Issue Reference:** The UX mirrors GitHub's issue creation page — a toolbar row above a textarea with Write/Preview tabs. NOT a WYSIWYG editor. Users type Markdown, preview renders it.

---

## Design Decisions

### Why Markdown (not rich HTML)?

1. **Storage simplicity** — Markdown is plain text, fits the existing `TEXT` column with zero migration
2. **Security** — No raw HTML stored in DB; rendering is controlled client-side with sanitization
3. **Portability** — Markdown can be rendered anywhere (Slack bot, future API, exports)
4. **GitHub familiarity** — Dev-team users already know Markdown from GitHub issues

### Why `@uiw/react-md-editor`?

- ~4.6 kB gzipped — lightest option with built-in toolbar + preview
- GitHub-style Write/Preview tabs out of the box
- Customizable toolbar — we strip to only: Bold, Italic, Unordered List, Ordered List, Code, Link
- No heavy deps (CodeMirror/ProseMirror/Lexical)
- TypeScript types included

### Why separate `react-markdown` for display?

- `@uiw/react-md-editor` is heavy to import just for rendering cards
- `react-markdown` (~8 kB gzip) is render-only, lighter for the card list
- Both use the same `unified`/`remark` ecosystem, so Markdown rendering is consistent
- Add `rehype-sanitize` to strip any XSS from rendered output

### Why increase max from 500 → 2000?

Markdown syntax adds overhead (`**bold**` = 4 extra chars, `- list item\n` adds prefix chars). 500 chars is too restrictive for formatted content. 2000 is generous without being excessive.

---

## Task 1: Install dependencies

**Files:**
- Modify: `packages/web/package.json`

**Step 1: Install the Markdown editor and renderer**

Run from monorepo root:
```bash
pnpm --filter @music-player/web add @uiw/react-md-editor react-markdown rehype-sanitize
```

This installs:
- `@uiw/react-md-editor` — the Write/Preview editor component (includes `@uiw/react-markdown-preview` internally)
- `react-markdown` — lightweight renderer for displaying Markdown in cards
- `rehype-sanitize` — XSS sanitization for rendered HTML

**Step 2: Verify install**

Run: `pnpm -r typecheck`
Expected: No errors (types are included in all three packages)

**Step 3: Commit**

```bash
git add packages/web/package.json pnpm-lock.yaml
git commit -m "chore(web): add markdown editor and renderer dependencies"
```

---

## Task 2: Increase description max length

**Files:**
- Modify: `packages/shared/src/constants.ts:250`
- Modify: `packages/server/src/routes/internal/feature-requests.ts` (schemas at lines 20-36)
- Modify: `packages/web/src/lib/feature-requests.ts` (schemas at lines 18-21, 50-54)

**Step 1: Update the constant**

In `packages/shared/src/constants.ts`, change line 250:

```typescript
// Before
export const FEATURE_REQUEST_DESCRIPTION_MAX = 500;

// After
export const FEATURE_REQUEST_DESCRIPTION_MAX = 2000;
```

No other changes needed — all Zod schemas already reference this constant, so they auto-update.

**Step 2: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 3: Commit**

```bash
git add packages/shared/src/constants.ts
git commit -m "feat(shared): increase feature request description max to 2000 for markdown"
```

---

## Task 3: Create the Markdown editor wrapper component

**Files:**
- Create: `packages/web/src/components/MarkdownEditor.tsx`

**Step 1: Create the component**

This wraps `@uiw/react-md-editor` with:
- Stripped-down toolbar (bold, italic, lists, code, link only)
- Dark theme styling to match the app
- Controlled value/onChange interface
- Character counter

```typescript
// packages/web/src/components/MarkdownEditor.tsx
import { commands } from "@uiw/react-md-editor";
import type { ReactNode } from "react";
import { lazy, Suspense, useId } from "react";

const MDEditor = lazy(() => import("@uiw/react-md-editor"));

const TOOLBAR_COMMANDS = [
  commands.bold,
  commands.italic,
  commands.divider,
  commands.unorderedListCommand,
  commands.orderedListCommand,
  commands.divider,
  commands.code,
  commands.link,
];

interface MarkdownEditorProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  maxLength: number;
  placeholder?: string;
  rows?: number;
  required?: boolean;
}

export function MarkdownEditor({
  id,
  value,
  onChange,
  maxLength,
  placeholder,
  rows = 6,
  required,
}: MarkdownEditorProps): ReactNode {
  const fallbackId = useId();
  const editorId = id ?? fallbackId;

  function handleChange(val?: string): void {
    const next = val ?? "";
    if (next.length <= maxLength) {
      onChange(next);
    }
  }

  return (
    <Suspense
      fallback={
        <textarea
          id={editorId}
          value={value}
          onChange={(e) => handleChange(e.target.value)}
          maxLength={maxLength}
          placeholder={placeholder}
          required={required}
          rows={rows}
          className="w-full resize-none rounded-lg border border-border bg-surface-elevated px-3 py-2 text-sm text-text-primary placeholder-text-muted outline-none focus:border-green-accent"
        />
      }
    >
      <div data-color-mode="dark" className="markdown-editor-wrapper">
        <MDEditor
          id={editorId}
          value={value}
          onChange={handleChange}
          commands={TOOLBAR_COMMANDS}
          extraCommands={[]}
          preview="edit"
          height={rows * 28}
          textareaProps={{
            placeholder,
            required,
            maxLength,
          }}
          visibleDragbar={false}
        />
      </div>
    </Suspense>
  );
}
```

Key decisions:
- **`lazy()` import** — `@uiw/react-md-editor` is ~4.6 kB; lazy-load so it doesn't block initial page render
- **`Suspense` fallback** — shows a plain `<textarea>` while the editor loads (progressive enhancement)
- **`data-color-mode="dark"`** — the library reads this attribute for dark theme
- **`preview="edit"`** — starts in Write mode (user can click Preview tab to see rendered output)
- **`extraCommands={[]}`** — removes the default right-side commands (fullscreen, etc.)
- **`visibleDragbar={false}`** — no resize handle (height is fixed)
- **`maxLength` enforcement** — both in the handler and as a textarea prop

**Step 2: Add CSS overrides for the editor**

The `@uiw/react-md-editor` has default styles that need tweaking to match the app's dark theme. Add overrides to the app's global CSS.

Find the global CSS file (likely `packages/web/src/styles/global.css` or `packages/web/src/app.css` or similar — check for the file that imports Tailwind). Add:

```css
/* Markdown editor overrides */
.markdown-editor-wrapper .w-md-editor {
  --color-canvas-default: var(--color-surface-elevated) !important;
  --color-border-default: var(--color-border) !important;
  --color-fg-default: var(--color-text-primary) !important;
  background-color: var(--color-surface-elevated);
  border: 1px solid var(--color-border);
  border-radius: 0.5rem;
  font-size: 0.875rem;
}

.markdown-editor-wrapper .w-md-editor-toolbar {
  background-color: var(--color-surface) !important;
  border-bottom: 1px solid var(--color-border) !important;
  border-radius: 0.5rem 0.5rem 0 0;
}

.markdown-editor-wrapper .w-md-editor-toolbar li > button {
  color: var(--color-text-secondary) !important;
}

.markdown-editor-wrapper .w-md-editor-toolbar li > button:hover {
  color: var(--color-text-primary) !important;
}

.markdown-editor-wrapper .w-md-editor-text-pre > code,
.markdown-editor-wrapper .w-md-editor-text-input {
  font-size: 0.875rem !important;
  line-height: 1.625 !important;
}

.markdown-editor-wrapper .wmde-markdown {
  background-color: var(--color-surface-elevated) !important;
  font-size: 0.875rem;
}
```

> **Note:** The exact CSS variable names (`--color-surface-elevated`, `--color-border`, etc.) depend on how Tailwind v4 theme is configured. Check `packages/web/src/app.css` or `tailwind.config.ts` for the actual custom property names. Adjust accordingly.

**Step 3: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 4: Commit**

```bash
git add packages/web/src/components/MarkdownEditor.tsx
# Also add the CSS file you modified
git commit -m "feat(web): add MarkdownEditor wrapper component with dark theme"
```

---

## Task 4: Create the Markdown display component

**Files:**
- Create: `packages/web/src/components/MarkdownContent.tsx`

**Step 1: Create the component**

This renders stored Markdown safely for display in request cards:

```typescript
// packages/web/src/components/MarkdownContent.tsx
import type { ReactNode } from "react";
import Markdown from "react-markdown";
import rehypeSanitize from "rehype-sanitize";

interface MarkdownContentProps {
  content: string;
  className?: string;
}

export function MarkdownContent({ content, className }: MarkdownContentProps): ReactNode {
  return (
    <div className={`prose prose-sm prose-invert max-w-none ${className ?? ""}`}>
      <Markdown rehypePlugins={[rehypeSanitize]}>{content}</Markdown>
    </div>
  );
}
```

Key decisions:
- **`rehype-sanitize`** — strips any dangerous HTML/XSS from the rendered output. Even though we store raw Markdown, a user could type raw HTML tags in Markdown. This plugin removes anything dangerous.
- **`prose prose-sm prose-invert`** — Tailwind Typography classes for readable Markdown rendering. If `@tailwindcss/typography` is not installed, this step will need to install it (see step 2 below).
- **`max-w-none`** — prevents prose from constraining width (the card handles width)

**Step 2: Check if `@tailwindcss/typography` is installed**

Run: `grep typography packages/web/package.json`

If NOT installed, add it:
```bash
pnpm --filter @music-player/web add @tailwindcss/typography
```

Then add to the Tailwind config or CSS (Tailwind v4 uses CSS-based config):
```css
@plugin "@tailwindcss/typography";
```

> **Note:** Check how Tailwind v4 is configured in this project. If using `@import "tailwindcss"` in CSS, the `@plugin` directive goes in the same CSS file.

If the project doesn't want the `prose` approach, an alternative is to add minimal custom styles:

```css
.markdown-content h1, .markdown-content h2, .markdown-content h3 {
  font-weight: 600;
  margin-top: 0.5em;
  margin-bottom: 0.25em;
}
.markdown-content ul, .markdown-content ol {
  padding-left: 1.5em;
  margin: 0.25em 0;
}
.markdown-content ul { list-style-type: disc; }
.markdown-content ol { list-style-type: decimal; }
.markdown-content code {
  background: var(--color-surface);
  padding: 0.125em 0.25em;
  border-radius: 0.25rem;
  font-size: 0.85em;
}
.markdown-content pre code {
  display: block;
  padding: 0.75em;
  overflow-x: auto;
}
.markdown-content a {
  color: var(--color-green-accent);
  text-decoration: underline;
}
.markdown-content p { margin: 0.25em 0; }
```

Then use `className="markdown-content"` instead of prose classes.

**Step 3: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 4: Commit**

```bash
git add packages/web/src/components/MarkdownContent.tsx
# Also add any CSS/config changes
git commit -m "feat(web): add MarkdownContent renderer with XSS sanitization"
```

---

## Task 5: Replace textarea with MarkdownEditor in SubmitForm

**Files:**
- Modify: `packages/web/src/routes/_app/feature-requests.tsx` — SubmitForm component (~lines 204-297)

**Step 1: Update the SubmitForm**

In `packages/web/src/routes/_app/feature-requests.tsx`, make these changes to the `SubmitForm` function:

1. **Add import** at the top of the file (with the other imports):
```typescript
import { MarkdownEditor } from "../../components/MarkdownEditor.js";
```

2. **Replace the description textarea block** inside `SubmitForm`. Find the `<div>` containing the description label and `<textarea>` and replace it with:

Replace:
```tsx
      <div>
        <label
          htmlFor="fr-description"
          className="mb-1 block text-xs font-medium text-text-secondary"
        >
          Description
          <span className="ml-0.5 text-red-400">*</span>
          <span className="ml-1 text-text-muted">
            ({description.length}/{FEATURE_REQUEST_DESCRIPTION_MAX})
          </span>
        </label>
        <textarea
          id="fr-description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          onBlur={() => setTouched((prev) => ({ ...prev, description: true }))}
          maxLength={FEATURE_REQUEST_DESCRIPTION_MAX}
          placeholder="Describe the feature and why it would be useful"
          required
          rows={3}
          className={`w-full resize-none rounded-lg border bg-surface-elevated px-3 py-2 text-sm text-text-primary placeholder-text-muted outline-none focus:border-green-accent ${showDescriptionError ? "border-red-400" : "border-border"}`}
        />
        {showDescriptionError && <p className="mt-1 text-xs text-red-400">Description is required</p>}
      </div>
```

With:
```tsx
      <div>
        <label
          htmlFor="fr-description"
          className="mb-1 block text-xs font-medium text-text-secondary"
        >
          Description
          <span className="ml-0.5 text-red-400">*</span>
          <span className="ml-1 text-text-muted">
            ({description.length}/{FEATURE_REQUEST_DESCRIPTION_MAX})
          </span>
        </label>
        <div onBlur={() => setTouched((prev) => ({ ...prev, description: true }))}>
          <MarkdownEditor
            id="fr-description"
            value={description}
            onChange={setDescription}
            maxLength={FEATURE_REQUEST_DESCRIPTION_MAX}
            placeholder="Describe the feature and why it would be useful. Supports **Markdown**."
            rows={6}
            required
          />
        </div>
        {showDescriptionError && <p className="mt-1 text-xs text-red-400">Description is required</p>}
      </div>
```

Changes:
- `<textarea>` → `<MarkdownEditor>` component
- `onChange` simplified — `MarkdownEditor` calls `onChange(string)` directly
- `onBlur` moved to a wrapper `<div>` since the editor is composite (toolbar + textarea)
- `rows={3}` → `rows={6}` to give more room for Markdown editing
- Placeholder updated to hint Markdown support
- Validation error border is handled by the wrapper div or the component itself — the editor has its own border styling. If validation-error border is needed, wrap with a conditional class:

```tsx
<div
  onBlur={() => setTouched((prev) => ({ ...prev, description: true }))}
  className={showDescriptionError ? "rounded-lg ring-1 ring-red-400" : ""}
>
```

**Step 2: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 3: Commit**

```bash
git add packages/web/src/routes/_app/feature-requests.tsx
git commit -m "feat(web): replace description textarea with Markdown editor in submit form"
```

---

## Task 6: Replace textarea with MarkdownEditor in edit form (RequestCard)

**Files:**
- Modify: `packages/web/src/routes/_app/feature-requests.tsx` — RequestCard edit mode (~lines 369-406)

**Step 1: Update the edit form textarea**

In the `RequestCard` component, the `editing` mode renders a form with a plain `<textarea>` for description. Replace it with `MarkdownEditor`.

Find the edit form `<textarea>` block (approximately lines 380-387):

Replace:
```tsx
        <textarea
          value={editDescription}
          onChange={(e) => setEditDescription(e.target.value)}
          maxLength={FEATURE_REQUEST_DESCRIPTION_MAX}
          required
          rows={3}
          className="w-full resize-none rounded-lg border border-border bg-surface-elevated px-3 py-2 text-sm text-text-primary outline-none focus:border-green-accent"
        />
```

With:
```tsx
        <MarkdownEditor
          value={editDescription}
          onChange={setEditDescription}
          maxLength={FEATURE_REQUEST_DESCRIPTION_MAX}
          placeholder="Describe the feature and why it would be useful. Supports **Markdown**."
          rows={6}
          required
        />
```

No new import needed — `MarkdownEditor` was already imported in Task 5.

**Step 2: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 3: Commit**

```bash
git add packages/web/src/routes/_app/feature-requests.tsx
git commit -m "feat(web): replace description textarea with Markdown editor in edit form"
```

---

## Task 7: Render Markdown in RequestCard display

**Files:**
- Modify: `packages/web/src/routes/_app/feature-requests.tsx` — RequestCard display (~line 447)

**Step 1: Import MarkdownContent**

Add to the imports at the top:
```typescript
import { MarkdownContent } from "../../components/MarkdownContent.js";
```

**Step 2: Replace the plain-text paragraph**

Find (approximately line 447):
```tsx
        <p className="text-sm text-text-secondary leading-relaxed">{request.description}</p>
```

Replace with:
```tsx
        <MarkdownContent content={request.description} className="text-text-secondary" />
```

This renders stored Markdown as formatted, sanitized HTML instead of raw text.

**Step 3: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 4: Commit**

```bash
git add packages/web/src/routes/_app/feature-requests.tsx
git commit -m "feat(web): render Markdown in feature request cards"
```

---

## Task 8: Server-side input validation update

**Files:**
- Modify: `packages/server/src/routes/internal/feature-requests.ts` (lines 20-36)
- Test: `packages/server/src/routes/internal/feature-requests.test.ts`

**Step 1: Review server-side Zod schemas**

The server schemas already reference `FEATURE_REQUEST_DESCRIPTION_MAX` from shared constants. Since we updated the constant in Task 2 (500 → 2000), the schemas auto-update. **No code change needed on the server.**

Verify by reading the create and update schemas in `packages/server/src/routes/internal/feature-requests.ts`:
```typescript
const createSchema = z.object({
  session_id: z.string(),
  title: z.string().min(1).max(FEATURE_REQUEST_TITLE_MAX),
  description: z.string().min(1).max(FEATURE_REQUEST_DESCRIPTION_MAX), // ← auto-updated to 2000
});
```

The DB column is `TEXT NOT NULL` with no length constraint — SQLite `TEXT` is unlimited. No migration needed.

**Step 2: Add a test for the new max length**

In `packages/server/src/routes/internal/feature-requests.test.ts`, add a test that verifies a 2000-char description is accepted:

```typescript
it("accepts descriptions up to 2000 characters", async () => {
  const longDescription = "a".repeat(2000);
  const res = await app.request("/feature-requests/create", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Internal-Secret": testSecret },
    body: JSON.stringify({
      session_id: testSessionId,
      title: "Long description test",
      description: longDescription,
    }),
  });
  expect(res.status).toBe(200);
  const body = await res.json();
  expect(body.success).toBe(true);
  expect(body.data.description).toBe(longDescription);
});

it("rejects descriptions over 2000 characters", async () => {
  const tooLong = "a".repeat(2001);
  const res = await app.request("/feature-requests/create", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Internal-Secret": testSecret },
    body: JSON.stringify({
      session_id: testSessionId,
      title: "Too long test",
      description: tooLong,
    }),
  });
  expect(res.status).toBe(400);
});
```

> **Note:** Adapt the test setup (headers, session_id, etc.) to match the existing test patterns in the file. Read the existing tests first.

**Step 3: Run tests**

Run: `pnpm test:server`
Expected: All tests pass

**Step 4: Commit**

```bash
git add packages/server/src/routes/internal/feature-requests.test.ts
git commit -m "test(server): add description max-length tests for 2000 char limit"
```

---

## Task 9: End-to-end verification

**No files to modify — verification only.**

**Step 1: Run full checks**

```bash
pnpm -r typecheck && pnpm lint && pnpm test:server
```

Expected: All pass.

**Step 2: Manual browser verification**

Start: `pnpm dev`
Navigate: `https://127.0.0.1:3000/feature-requests`

Verify:
- [ ] "Submit an idea" button opens form
- [ ] Description field shows Markdown editor with toolbar (Bold, Italic, Lists, Code, Link)
- [ ] Typing `**bold text**` and clicking Preview tab shows **bold text**
- [ ] Character counter increments with Markdown syntax
- [ ] Submitting a request with Markdown description works
- [ ] Request card renders Markdown formatting (bold, lists, code, links)
- [ ] Clicking Edit on a request shows Markdown editor pre-filled with raw Markdown
- [ ] Saving edit preserves Markdown formatting
- [ ] Long descriptions (up to 2000 chars) are accepted
- [ ] XSS attempt: typing `<script>alert('xss')</script>` in description → script tag is stripped in rendered output
- [ ] Empty description still shows validation error (red asterisk, red border)
- [ ] Plain old text descriptions (existing data) render fine (Markdown is a superset of plain text)

---

## Files Summary

| File | Action | Task |
|------|--------|------|
| `packages/shared/src/constants.ts` | Modify | 2 |
| `packages/web/package.json` | Modify | 1 |
| `packages/web/src/components/MarkdownEditor.tsx` | Create | 3 |
| `packages/web/src/components/MarkdownContent.tsx` | Create | 4 |
| `packages/web/src/routes/_app/feature-requests.tsx` | Modify | 5, 6, 7 |
| `packages/web/src/app.css` (or global CSS) | Modify | 3 |
| `packages/server/src/routes/internal/feature-requests.test.ts` | Modify | 8 |

## Backwards Compatibility

- Existing plain-text descriptions render correctly — Markdown is a superset of plain text
- No database migration needed — `TEXT` column stores Markdown strings the same way
- Server API is unchanged — still accepts/returns a `description` string
- The only breaking change is the max-length increase (500 → 2000), which is additive

## Security Considerations

- **XSS prevention**: `rehype-sanitize` strips dangerous HTML from rendered Markdown output
- **Storage**: Raw Markdown stored, not HTML — no stored XSS vectors
- **Server**: Parameterized SQL prevents injection regardless of content
- **Length**: Capped at 2000 chars server-side via Zod schema
