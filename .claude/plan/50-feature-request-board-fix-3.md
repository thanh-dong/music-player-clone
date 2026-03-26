# Feature Request Board — Missing "Submit an Idea" Button Fix

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** Fix the Feature Requests page so users can actually create new feature requests — the "Submit an idea" toggle button is missing from the UI.

**Architecture:** The page component (`feature-requests.tsx`) has a `showForm` state and a `<SubmitForm>` component already wired up. The only problem is there is no button anywhere in the JSX that calls `setShowForm(true)`. The form is permanently hidden. The fix adds a "+ Submit an idea" button between the page title area and the filter tabs, consistent with the spec's wireframe.

**Tech Stack:** React 19, TanStack Router, Tailwind v4, lucide-react, framer-motion

---

## Root Cause Analysis

In `packages/web/src/routes/_app/feature-requests.tsx`:

- **Line 71:** `const [showForm, setShowForm] = useState(false);` — form starts hidden
- **Line 98-107:** `{showForm && <SubmitForm ... />}` — form renders only when `showForm` is `true`
- **Line 101:** `setShowForm(false)` — form hides on successful submit (the only call to `setShowForm`)
- **Missing:** There is **no button** that calls `setShowForm(true)` — the form can never be opened

The spec wireframe (`.claude/tasks/50-feature-request-board.md` line 155) shows `[+ Submit an idea] ← collapsible form` in the header area. This button was never implemented.

Additionally, the `RequestCard` component has `currentUserId` aliased to `_currentUserId` (line 258) — it was unused-renamed, likely during a lint cleanup, but it's actually not used directly (the `request.is_own` flag handles ownership). This is fine but worth noting.

---

## Task 1: Add the "Submit an Idea" toggle button

**Files:**
- Modify: `packages/web/src/routes/_app/feature-requests.tsx`

**Step 1: Add the Lightbulb and Plus icons to the import**

In `feature-requests.tsx`, the existing lucide-react import (line 11) is:
```typescript
import { ChevronDown, ChevronUp, Pencil, Trash2 } from "lucide-react";
```

Change it to:
```typescript
import { ChevronDown, ChevronUp, Lightbulb, Pencil, Plus, Trash2, X } from "lucide-react";
```

`Plus` is for the submit button icon, `X` is for closing the form, and `Lightbulb` is for the page subtitle/decoration (optional — matches sidebar nav icon).

**Step 2: Add the toggle button and close button in the page JSX**

In the `FeatureRequestsPage` function, between the opening `<div className="w-full  space-y-6">` (line 96) and the `{/* Submit form */}` comment (line 97), add a button row:

Replace lines 95–107:
```tsx
        <div className="w-full  space-y-6">
          {/* Submit form */}
          {showForm && (
            <SubmitForm
              onSuccess={() => {
                setShowForm(false);
                queryClient.invalidateQueries({
                  queryKey: ["feature-requests"],
                });
              }}
            />
          )}
```

With:
```tsx
        <div className="w-full space-y-6">
          {/* Submit toggle + form */}
          <div className="flex items-center justify-between">
            <p className="text-sm text-text-secondary">
              Share your ideas and vote on what to build next
            </p>
            <button
              type="button"
              onClick={() => setShowForm((prev) => !prev)}
              className="flex shrink-0 items-center gap-1.5 rounded-lg bg-green-accent px-4 py-2 text-sm font-semibold text-page-bg transition-opacity hover:opacity-90"
            >
              {showForm ? (
                <>
                  <X size={16} />
                  Cancel
                </>
              ) : (
                <>
                  <Plus size={16} />
                  Submit an idea
                </>
              )}
            </button>
          </div>

          {showForm && (
            <SubmitForm
              onSuccess={() => {
                setShowForm(false);
                queryClient.invalidateQueries({
                  queryKey: ["feature-requests"],
                });
              }}
            />
          )}
```

**Why this approach:**
- Adds a visible, always-present button at the top of the page
- Toggles between "Submit an idea" (with Plus icon) and "Cancel" (with X icon) for clear affordance
- Adds a subtitle line for context, matching how the spec describes the page
- Uses existing design tokens (`bg-green-accent`, `text-page-bg`) consistent with the app's CTA style
- The button position (top-right) follows the spec wireframe layout

**Step 3: Also remove the underscore alias for `currentUserId`**

Line 258 has:
```typescript
  currentUserId: _currentUserId,
```

This parameter is indeed unused in the `RequestCard` body (ownership is handled via `request.is_own`). However, renaming it with `_` is a backwards-compatibility hack. Since it's genuinely unused, either:
- Keep it as-is (it's harmless), OR
- Remove the prop from `RequestCardProps` interface and the destructuring entirely

**Recommendation:** Leave it as-is for this fix — it's out of scope and would require touching the call site too.

**Step 4: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors. The new `Lightbulb`, `Plus`, and `X` imports from lucide-react are valid.

Note: If `Lightbulb` is not used in the JSX (only `Plus` and `X` are used), remove it from the import to avoid an unused-import lint error. Only include imports that are actually referenced.

**Step 5: Commit**

```bash
git add packages/web/src/routes/_app/feature-requests.tsx
git commit -m "fix(feature-requests): add missing 'Submit an idea' toggle button"
```

---

## Task 2: Animate the form appearance

**Files:**
- Modify: `packages/web/src/routes/_app/feature-requests.tsx`

The page already imports `AnimatePresence` and `motion` from framer-motion (line 10). Wrap the `SubmitForm` conditional in an `AnimatePresence` with a `motion.div` for a smooth expand/collapse.

**Step 1: Wrap the submit form with AnimatePresence**

Replace the `{showForm && <SubmitForm ... />}` block with:

```tsx
          <AnimatePresence initial={false}>
            {showForm && (
              <motion.div
                key="submit-form"
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.2, ease: "easeInOut" }}
                className="overflow-hidden"
              >
                <SubmitForm
                  onSuccess={() => {
                    setShowForm(false);
                    queryClient.invalidateQueries({
                      queryKey: ["feature-requests"],
                    });
                  }}
                />
              </motion.div>
            )}
          </AnimatePresence>
```

**Step 2: Type-check and lint**

Run: `pnpm -r typecheck && pnpm lint`
Expected: No errors

**Step 3: Commit**

```bash
git add packages/web/src/routes/_app/feature-requests.tsx
git commit -m "feat(feature-requests): animate submit form expand/collapse"
```

---

## Task 3: Visual verification

**Step 1: Start dev servers**

Run: `pnpm dev`

**Step 2: Navigate to the feature requests page**

Open `https://127.0.0.1:3000/feature-requests` in the browser (or use Playwright MCP).

**Step 3: Verify the following**

- [ ] "Submit an idea" button is visible at the top-right of the page
- [ ] Clicking it reveals the form with a smooth animation
- [ ] Button text changes to "Cancel" with an X icon when form is open
- [ ] Clicking "Cancel" hides the form
- [ ] Submitting a valid feature request:
  - Closes the form
  - Shows the new request in the list with vote count = 1
  - Button reverts to "Submit an idea"
- [ ] Filter tabs still work
- [ ] Voting on other people's requests works
- [ ] Empty state message shows when no requests exist

---

## Summary of Changes

| File | Change |
|------|--------|
| `packages/web/src/routes/_app/feature-requests.tsx` | Add "Submit an idea" toggle button, animate form, add Plus/X icons import |

## Acceptance Criteria Addressed

- [x] Any logged-in user can submit a feature request with title + description (was blocked by missing button)
- [x] Form is collapsible as specified in wireframe
- [x] Smooth animation on form show/hide (using existing framer-motion)
- [x] All other existing functionality preserved (voting, edit/delete, admin status, filters, real-time)
