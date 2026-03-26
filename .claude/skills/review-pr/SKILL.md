---
name: review-pr
description: Use when reviewing pull requests against their linked issues, checking code standards compliance, and posting inline review comments on GitHub. Do NOT use for creating PRs or implementing code changes.
argument-hint: [pr-url] [issue-url]
user-invocable: true
disable-model-invocation: false
allowed-tools: Bash, Read, Grep, Glob, Agent, Skill
license: MIT
---

# PR Review

Review a pull request against its linked issue and project code standards, then post a summary review and inline comments on GitHub.

## When to Use

Invoke this skill when:
- Reviewing a pull request before merging
- Validating PR changes against a linked GitHub issue
- Checking code standards compliance across changed files
- Posting structured review feedback with inline comments on GitHub

## Input

`$ARGUMENTS` should contain:
- PR URL (required): GitHub pull request link
- Issue URL (optional): GitHub issue link the PR addresses

Extract the owner/repo and PR number from the PR URL. Extract issue number from the issue URL if provided.

## Workflow

### Step 1: Gather Context (parallel)

Run these `gh` commands in parallel:

```bash
gh pr view {number} --json title,body,state,headRefName,baseRefName,additions,deletions,changedFiles,files,commits,url
gh pr diff {number}
gh issue view {issue_number} --json title,body,labels,state  # if issue URL provided
```

### Step 2: Load Code Standards

Invoke the `music-player-standards` skill to load project-specific standards and the validation checklist.

### Step 3: Read Modified Files

For each file in the PR diff, read the original file from the local repo to understand existing patterns and context. Read the diff thoroughly.

### Step 4: Analyze

Evaluate the PR across these dimensions using the [review template](references/review-template.md):

1. Issue alignment: does the PR deliver what the issue specifies?
2. Code standards: run through the validation checklist
3. Architecture: module boundaries, security, data flow
4. Code quality: dead code, duplication, missing error handling
5. Tests: coverage of key scenarios

Classify each finding by severity: critical, major, minor.

### Step 5: Post Summary Review

Post a summary review comment on the PR using `gh pr review`:

```bash
gh pr review {number} --comment --body "$(cat <<'EOF'
{review body}
EOF
)"
```

The summary must include: issue alignment table, what works well, issues to address (grouped by severity), standards checklist, and a verdict with score out of 10.

### Step 6: Post Inline Comments

Get the HEAD commit SHA and calculate correct file line numbers by cross-referencing the diff with the actual file at the PR branch HEAD:

```bash
gh api repos/{owner}/{repo}/pulls/{number} --jq '.head.sha'
gh api repos/{owner}/{repo}/contents/{path}?ref={branch} --jq '.content' | base64 -d | grep -n "{pattern}"
```

Build a JSON review payload and post via the GitHub API:

```bash
gh api repos/{owner}/{repo}/pulls/{number}/reviews -X POST --input /tmp/pr-review.json
```

The JSON must use the `comments` array format with `path`, `line`, and `body` fields. Line numbers must fall within diff hunks or the API rejects them.

## Review Comment Style

- Lead each inline comment with a short title in bold
- Provide a concrete suggestion or code snippet when possible
- Keep tone constructive and professional
- Do not nitpick formatting unless it violates project standards

## References

- [review-template.md](references/review-template.md): Summary format, inline comment JSON structure, line number resolution, severity classification, and scoring guide
