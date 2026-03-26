---
name: deploy-team-of-agents
description: Deploy and manage a team of Claude agents working in parallel on complex tasks with shared task lists and direct inter-agent communication
user-invocable: true
disable-model-invocation: false
allowed-tools: TeamCreate, TaskCreate, TaskList, TaskGet, TaskUpdate, Agent, SendMessage
version: 1.0.0
---

## Purpose

Deploy coordinated teams of Claude agents that work in parallel with shared task lists and direct peer-to-peer communication. Unlike subagents that only report to the main agent, teammates can message each other directly and self-coordinate through a shared task list.

## When to Use

Use agent teams when parallel exploration adds real value:

- Research and review from multiple angles simultaneously
- New modules or features split into independent pieces
- Debugging with competing hypotheses tested in parallel
- Cross-layer coordination spanning frontend, backend, and tests

Prefer subagents for sequential tasks, same-file edits, or work with many dependencies.

## Prerequisites

Enable agent teams first. Set in settings.json or environment:

```json
{
  "env": {
    "CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS": "1"
  }
}
```

## How to Use

### 1. Create a Team

Describe your task and desired team structure in natural language:

```
Create an agent team to explore this from different angles: one teammate on UX,
one on technical architecture, one playing devil's advocate.
```

Or specify exact teammates:

```
Create a team with 4 teammates to refactor these modules in parallel.
Use Sonnet for each teammate.
```

### 2. Assign Tasks

The lead creates tasks and teammates claim work:

```
Create task: Review authentication module for security issues
Assign to: security-reviewer teammate
```

Teammates self-claim unassigned, unblocked tasks automatically.

### 3. Communicate with Teammates

- **In-process mode**: Press Shift+Down to cycle through teammates
- **Split panes**: Click into a teammate's pane to interact directly
- **Message specific teammate**: Tell the lead to send a message
- **Broadcast**: Send to all teammates (use sparingly)

### 4. Control Display Mode

Default is "auto" (split panes in tmux, in-process otherwise). Override in settings.json:

```json
{
  "teammateMode": "in-process"
}
```

Or force for one session:

```bash
claude --teammate-mode in-process
```

### 5. Plan Approval (Optional)

For complex tasks, require teammates to plan first:

```
Spawn an architect teammate to refactor the auth module.
Require plan approval before they make changes.
```

### 6. Shut Down

Gracefully end individual teammates:

```
Ask the researcher teammate to shut down
```

Clean up the entire team when done:

```
Clean up the team
```

Always use the lead for cleanup, not teammates.

## Best Practices

- Give teammates enough context in spawn prompts (no conversation history inherited)
- Start with 3-5 teammates; 5-6 tasks per teammate
- Break work so each teammate owns different files
- Start with research/review before parallel implementation
- Wait for teammates to finish before the lead proceeds

## Limitations

- No session resumption with `/resume` or `/rewind`
- Task status can lag; manually update if stuck
- One team per session, no nested teams
- Token costs scale linearly with team size
- Split panes require tmux or iTerm2
