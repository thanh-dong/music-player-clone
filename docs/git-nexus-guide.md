# Using GitNexus

Graph-powered code intelligence for AI coding agents. Index any codebase into a knowledge graph, then query it from Cursor, Claude Code, Windsurf, or any MCP-compatible tool.

## Quick Start

Install globally, then run setup and analyze:

```bash
# Step 1: Install (run anywhere)
npm install -g gitnexus

# Step 2: Configure AI editors (run anywhere, one-time)
gitnexus setup

# Step 3: Index your repo (run inside the git repo you want to index)
cd your-project
gitnexus analyze
```

Setup writes MCP config to your AI editors. Analyze builds the knowledge graph from your repo. After that, your AI agent can query it directly.

## Indexing a Repository

Run this in any git repo:

```bash
cd your-project
gitnexus analyze
```

This walks your files, parses ASTs with Tree-sitter, resolves imports/calls/inheritance, detects code communities, traces execution flows, and builds search indexes. On first run it takes a few minutes depending on repo size.

### Options

```bash
gitnexus analyze --embeddings    # enable semantic search (slower, uses HuggingFace)
gitnexus analyze --skills        # generate repo-specific agent skills
gitnexus analyze --force         # re-index even if already up to date
gitnexus analyze --verbose       # show ingestion warnings
gitnexus analyze /path/to/repo   # index a specific repo
```

Skip `.gitignore` by setting `GITNEXUS_NO_GITIGNORE=1` before running.

### About embeddings

Without `--embeddings`, search uses BM25 keyword matching only. With `--embeddings`, GitNexus generates vector embeddings locally using HuggingFace transformers.js (no API key needed). This enables semantic search -- find code by meaning, not just exact keywords.

Embeddings only run when the graph has fewer than 50k nodes. Check if embeddings exist by inspecting `.gitnexus/meta.json` -- the `stats.embeddings` field shows the count (0 means none).

Important: re-running `analyze` without `--embeddings` will delete any previously generated embeddings. If you have embeddings and want to keep them, always include `--embeddings`.

### About skills

There are two types of skills installed during analyze:

1. Core skills (always installed) -- 6 skills copied to `.claude/skills/gitnexus/` in your project: exploring, debugging, impact-analysis, refactoring, guide, cli. These are the same skills that `gitnexus setup` installs to your user scope (`~/.claude/skills/`). There is no flag to skip this -- it happens on every `analyze` run.

2. Community skills (only with `--skills`) -- auto-generated from detected code clusters, placed in `.claude/skills/generated/`. Each skill documents a functional area of your codebase with key files, entry points, and execution flows.

If you already have core skills in user scope and want to avoid duplicates in project scope, delete the project skills after analyzing:

```bash
gitnexus analyze
rm -rf .claude/skills/gitnexus/
```

### What gets stored

All index data lives in `.gitnexus/` inside your repo (automatically gitignored). A global registry at `~/.gitnexus/registry.json` tracks all indexed repos.

### Supported languages

TypeScript, JavaScript, Python, Java, Kotlin, C#, Go, Rust, PHP, Ruby, Swift, C, C++

## Connecting to AI Editors

### Claude Code

```bash
gitnexus setup
```

This runs `claude mcp add gitnexus -- npx -y gitnexus mcp` and installs skills and hooks. Restart Claude Code after setup.

The hooks do two things:

- PreToolUse on Grep/Glob/Bash: enriches your searches with graph context
- PostToolUse on git commit/merge: reminds you to reindex

### Cursor

Setup writes MCP config to `~/.cursor/mcp.json`. Open Cursor settings, go to MCP, and verify gitnexus appears. Also installs hooks to intercept grep/rg searches.

### OpenCode

Setup writes config to `~/.config/opencode/config.json`.

### Any MCP client

Start the MCP server manually:

```bash
npx -y gitnexus mcp
```

This exposes all tools over stdio. Connect it to any MCP-compatible client.

## MCP Tools

Once connected, your AI agent gets 7 tools.

### gitnexus_query

Find code by concept. Returns execution flows ranked by relevance.

```json
{
  "query": "user authentication flow",
  "task_context": "adding OAuth support",
  "goal": "find where tokens are validated",
  "limit": 5,
  "repo": "my-project"
}
```

### gitnexus_context

360-degree view of a symbol. Shows callers, callees, and which processes it participates in.

```json
{
  "name": "validateUser",
  "file_path": "src/auth/service.ts",
  "include_content": true
}
```

Use `uid` instead of `name` when you already have a symbol UID from a previous query for zero-ambiguity lookup.

### gitnexus_impact

Blast radius analysis. What breaks if you change a symbol.

```json
{
  "target": "validateUser",
  "direction": "upstream",
  "maxDepth": 3,
  "relationTypes": ["CALLS", "IMPORTS"],
  "includeTests": false
}
```

`direction: "upstream"` shows what depends on the target (who calls it). `direction: "downstream"` shows what the target depends on (what it calls).

Risk levels:

- d=1: WILL BREAK direct callers
- d=2: LIKELY AFFECTED indirect dependents
- d=3: MAY NEED TESTING transitive deps

### gitnexus_detect_changes

Check what your uncommitted changes affect.

```json
{
  "scope": "unstaged"
}
```

Scope options: `unstaged`, `staged`, `all`, `compare`. Use `compare` with `base_ref` to diff against a branch.

### gitnexus_rename

Safe multi-file rename using the graph.

```json
{
  "symbol_name": "validateUser",
  "new_name": "authenticateUser",
  "dry_run": true
}
```

Always run with `dry_run: true` first to preview changes. Set to `false` to apply.

### gitnexus_cypher

Run raw Cypher queries against the graph.

```json
{
  "query": "MATCH (f:Function)-[:CALLS]->(t:Function) RETURN f.name, t.name LIMIT 10"
}
```

### gitnexus_list_repos

List all indexed repositories with stats.

```json
{}
```

## MCP Resources

Resources provide instant context without tool calls:

| Resource                                | Use for                            |
| --------------------------------------- | ---------------------------------- |
| `gitnexus://repo/{name}/context`        | Codebase overview, staleness check |
| `gitnexus://repo/{name}/clusters`       | All functional areas               |
| `gitnexus://repo/{name}/processes`      | All execution flows                |
| `gitnexus://repo/{name}/process/{name}` | Step-by-step execution trace       |
| `gitnexus://repo/{name}/schema`         | Graph schema for Cypher queries    |

Read `gitnexus://repo/{name}/context` first in any session to check if the index is fresh.

## CLI Direct Commands

Use these without an AI agent for quick lookups or in scripts.

## Skills vs CLI vs MCP Tools

There are three layers that do the same thing:

```
skill (tells agent what to do) -> MCP tool (executes the logic) -> CLI command (same logic, for terminal)
```

When working inside Claude Code, you rarely need to run CLI commands directly. Instead, describe what you need ("trace this bug", "what breaks if I change this") and the installed skills guide the agent to call the right MCP tools automatically.

Use CLI commands directly only when:

- Working outside an AI agent
- Running in scripts or CI pipelines
- Doing quick terminal lookups

```bash
# Search by concept
gitnexus query "authentication flow" --limit 5

# Symbol context
gitnexus context validateUser --file src/auth/service.ts

# Impact analysis
gitnexus impact validateUser --direction upstream --depth 3

# Custom graph queries
gitnexus cypher "MATCH (f:Function)-[:CALLS]->(t) RETURN f.name, t.name"

# List indexed repos
gitnexus list

# Check index status
gitnexus status

# Delete index
gitnexus clean

# Delete all indexes
gitnexus clean --all --force
```

## Web UI

### Standalone

Open [gitnexus.vercel.app](https://gitnexus.vercel.app) and either drag-and-drop a repo ZIP or clone from GitHub. Parsed entirely in the browser with WASM. Handles up to roughly 5k files.

### Connected mode

Start the bridge server in your indexed repo:

```bash
cd your-project
gitnexus analyze
gitnexus serve
```

Default is `127.0.0.1:4747`. Open [gitnexus.vercel.app](https://gitnexus.vercel.app) and it auto-detects the local server. No file size limits since the graph lives on disk.

Options:

```bash
gitnexus serve --port 8080
gitnexus serve --host 0.0.0.0   # allow remote access
```

The web UI supports graph exploration, AI chat, and code navigation when connected.

## Wiki Generation

Generate a repo wiki from the knowledge graph using an LLM:

```bash
gitnexus wiki --api-key sk-... --model gpt-4o
gitnexus wiki --gist           # publish as GitHub Gist after generation
gitnexus wiki --force          # regenerate all pages (ignore cache)
gitnexus wiki --concurrency 5  # parallel LLM calls (default: 3)
```

Default model is `minimax/minimax-m2.5`. You can set any OpenAI-compatible model and base URL. The API key is saved to `~/.gitnexus/config.json`.

Embeddings are not required. Wiki reads the graph structure (files, exports, calls, processes) -- a plain `gitnexus analyze` without `--embeddings` is sufficient.

### How wiki works

Wiki reads from the knowledge graph and uses an LLM to write documentation pages.

Phase 0 -- Gather structure from the graph
Queries the graph for all files, their exported symbols, call edges between files, and execution flows. Pure graph queries, no LLM needed.

Phase 1 -- Build module tree (1 LLM call)
Sends the full file list with exports to the LLM. The LLM groups files into logical modules (e.g., "Authentication", "Database", "API Routes") and produces a tree of modules and sub-modules. This is the "Grouping files into modules" step you see in the progress bar.

Phase 2 -- Generate module pages (1 LLM call per module)
For each module, sends the directory tree, exported symbols, call edges, and related execution flows to the LLM. The LLM writes a markdown page documenting that module. Leaf modules run in parallel (respecting `--concurrency`). Parent modules run after their children since they reference child summaries.

Phase 3 -- Generate overview page (1 LLM call)
Sends all inter-module call edges to the LLM. Generates a top-level overview with a map of how modules relate to each other.

Finally -- Bundles all markdown pages into an HTML viewer at `.gitnexus/wiki/`.

### Incremental updates

Wiki tracks the git commit hash. On subsequent runs, it diffs against the last wiki commit and only regenerates module pages for changed files. Use `--force` to regenerate everything.

### Wiki output

Generated wiki lives at `.gitnexus/wiki/` inside your repo. It contains:

- One markdown page per module (e.g., `authentication.md`, `database.md`)
- An overview page mapping all modules
- An HTML viewer that bundles everything into a browsable wiki

### Resetting wiki LLM config

The wiki LLM configuration is stored at `~/.gitnexus/config.json`. To reset:

```bash
# Check current config
cat ~/.gitnexus/config.json

# Delete and reconfigure with new values
rm ~/.gitnexus/config.json
gitnexus wiki --api-key sk-new-key --model gpt-4o --base-url https://api.openai.com/v1

# Or edit directly
nano ~/.gitnexus/config.json
```

You can also override on each run with `--api-key`, `--model`, and `--base-url` flags without saving to the config file.

## Workflow Patterns

### Exploring unfamiliar code

1. Read `gitnexus://repo/{name}/clusters` to see all functional areas
2. Read `gitnexus://repo/{name}/processes` to see execution flows
3. Run `gitnexus_query` with a concept to find relevant flows
4. Read `gitnexus://repo/{name}/process/{name}` for step-by-step traces

### Debugging

1. `gitnexus_query` with the error or symptom
2. `gitnexus_context` on suspect functions to see callers/callees
3. Read the process trace to follow execution step by step

### Before editing code

1. `gitnexus_impact` on the target symbol (direction: upstream)
2. Check d=1 results for direct callers that will break
3. Make your changes, update all d=1 dependents
4. `gitnexus_detect_changes` to verify scope matches expectations

### Refactoring

1. `gitnexus_rename` with `dry_run: true` first
2. Review the preview output
3. Run with `dry_run: false` to apply
4. `gitnexus_detect_changes` to confirm

### Keeping the index fresh

The index tracks the git commit hash. After commits, the PostToolUse hook will remind you to reindex. Run:

```bash
gitnexus analyze                # reindex (preserves existing index, updates incrementally)
gitnexus analyze --embeddings   # same but regenerates semantic embeddings
```

## Graph Schema

Node types: File, Folder, Function, Class, Interface, Method, CodeElement, Community, Process, plus language-specific types (Struct, Enum, Trait, Impl, etc.).

Relationship types:

- `CONTAINS` file/folder hierarchy
- `DEFINES` symbol definitions
- `CALLS` function calls
- `IMPORTS` module imports
- `EXTENDS` / `IMPLEMENTS` inheritance
- `HAS_METHOD` / `HAS_PROPERTY` class structure
- `OVERRIDES` method overrides
- `ACCESSES` field access (read or write)
- `STEP_IN_PROCESS` execution flow steps

Use `gitnexus://repo/{name}/schema` to get the full schema for writing Cypher queries.

## Environment Variables

| Variable                  | Purpose                         |
| ------------------------- | ------------------------------- |
| `GITNEXUS_NO_GITIGNORE=1` | Skip .gitignore during indexing |
| `GITNEXUS_VERBOSE=1`      | Show ingestion warnings         |
| `GITNEXUS_DEBUG`          | Enable hook debug logging       |
| `GITNEXUS_API_KEY`        | LLM API key for wiki            |
| `OPENAI_API_KEY`          | Fallback LLM API key            |
