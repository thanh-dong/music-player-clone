# c3-108: Slack Integration

> Part of [C3-1: API Server](../README.md)

## Overview

| Aspect | Value |
|--------|-------|
| **Code Location** | `packages/server/src/lib/slack-notify.ts`, `slack-verify.ts`, `routes/slack.ts` |
| **Slash Command** | `/add [youtube-url]` |
| **Bot Channel** | `SLACK_MUSIC_CHANNEL_ID` |

Slack integration for song submission via slash command, bot notifications to the #music channel, and HMAC-SHA256 request signature verification.

## Component Diagram

```mermaid
flowchart LR
    SLACK["Slack Platform"]

    subgraph c3_108["c3-108: Slack Integration"]
        VERIFY["Signature Verification\n(HMAC-SHA256)"]
        SLASH["Slash Command Handler\n(/add)"]
        NOTIFY["Bot Notifications\n(postToMusic)"]
    end

    SLACK -->|"POST /slack/commands/add"| VERIFY
    VERIFY --> SLASH
    SLASH --> c3_107["c3-107 Queue Engine"]
    c3_107 --> NOTIFY
    NOTIFY -->|"chat.postMessage"| SLACK
```

## Slash Command Flow

```mermaid
sequenceDiagram
    participant User as Slack User
    participant Slack
    participant Verify as Signature Verify
    participant Handler as Slash Handler
    participant Queue as c3-107 Queue Engine

    User->>Slack: /add https://youtube.com/watch?v=...
    Slack->>Verify: POST /slack/commands/add
    Verify->>Verify: HMAC-SHA256 check
    Verify->>Handler: Verified request
    Handler->>Handler: Parse form body
    Handler->>Queue: addSongCore(slack_id, url)
    Queue-->>Handler: { success, song }
    Handler-->>Slack: Ephemeral response
    Handler->>Slack: Post to #music (fire-and-forget)
```

## Signature Verification

Algorithm:
1. Check timestamp not stale (within `SLACK_SIGNATURE_MAX_AGE_SECONDS` = 300s)
2. Compute `HMAC-SHA256("v0:{timestamp}:{body}")`
3. Constant-time comparison with provided `X-Slack-Signature`

Prevents replay attacks and request forgery.

## Bot Notifications

`postToMusic(text)` sends messages to the configured #music channel. Used for:

- **Now playing:** When a new song starts (title + submitter)
- **Daily reset:** Summary (top song, stats) + announcement

Messages are fire-and-forget (errors logged but not thrown).

## App State Management

`slack-notify.ts` also manages the `app_state` key-value table:

| Key | Purpose |
|-----|---------|
| `now_playing_id` | Currently playing song ID (cleared on daily reset) |

## Dependencies

| Depends On | Purpose |
|------------|---------|
| c3-107 Queue Engine | Song submission via `addSongCore()` |
| c3-102 Database | User lookup by `slack_id` |

| Depended By | Purpose |
|-------------|---------|
| c3-107 Queue Engine | Slack notifications (now-playing, reset) |
