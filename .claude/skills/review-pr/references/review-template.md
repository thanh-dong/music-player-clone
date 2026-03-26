## PR Review Template

Use this structure for the summary review comment posted on the PR.

## Format

```markdown
## PR Review: {pr title}

Reviewed against issue #{number} requirements and project code standards.

---

## Issue Alignment

| Requirement | Status |
|---|---|
| {requirement from issue} | {pass/partial/fail with note} |

---

## What works well

- {positive observation 1}
- {positive observation 2}

---

## Issues to address

### 1. {Issue title}

`{file path}` {description with context}:

\`\`\`{language}
{code snippet showing the problem or suggested fix}
\`\`\`

---

## Standards checklist

| Check | Result |
|---|---|
| Exported functions have explicit return types | {pass/fail} |
| Type-only imports use `import type` | {pass/fail} |
| Relative imports include `.js` extension | {pass/fail} |
| No `any` type | {pass/fail} |
| SQL uses parameterized prepared statements | {pass/fail} |
| Responses use `c.json()` with envelope | {pass/fail} |
| Props as `${Name}Props` interface | {pass/fail} |
| TanStack Query with staleTime | {pass/fail} |
| Tailwind variants in Record objects | {pass/fail} |
| File naming conventions | {pass/fail} |
| Module boundaries respected | {pass/fail} |

---

## Verdict: {score}/10

{1-2 sentence summary of overall quality and what needs to happen for merge.}
```

## Inline Comment Format

```json
{
  "commit_id": "{head_sha}",
  "event": "COMMENT",
  "body": "Inline comments on specific lines below.",
  "comments": [
    {
      "path": "{file_path}",
      "line": {line_number_in_new_file},
      "body": "**{Short title}**\n\n{Description with context and suggestion.}"
    }
  ]
}
```

## Line Number Resolution

GitHub rejects comments on lines not in the diff. For files with partial diffs (modified files), resolve correct line numbers:

1. Get file content at PR branch HEAD
2. Search for the target code pattern with `grep -n`
3. Verify the line falls within a diff hunk range

For new files (entire file is the diff), any line number is valid.

## Severity Classification

- Critical: security vulnerability, data loss risk, broken functionality
- Major: spec gap, duplicated logic, dead code, missing controls
- Minor: naming inconsistency, readability concern, style preference

## Scoring Guide

| Score | Meaning |
|---|---|
| 9-10 | Merge-ready, minor or no issues |
| 7-8 | Solid work, a few issues to fix before merge |
| 5-6 | Functional but needs significant revisions |
| 3-4 | Major gaps in requirements or quality |
| 1-2 | Needs fundamental rework |
