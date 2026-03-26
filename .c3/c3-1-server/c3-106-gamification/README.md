# c3-106: Gamification

> Part of [C3-1: API Server](../README.md)

## Overview

| Aspect | Value |
|--------|-------|
| **Code Location** | `packages/server/src/lib/points.ts`, `achievements.ts` |
| **Achievement Types** | 7 |
| **Point Events** | 4 positive + 1 clawback |

Points system with transaction safety, 7 achievement types triggered by game events, and streak tracking for consecutive active days.

## Points System

### Award Events

| Reason | Points | Trigger |
|--------|--------|---------|
| `song_submitted` | +5 | Song added to queue |
| `vote_received` | +2 | Another user votes on your song |
| `song_played` | +10 | Your song finishes playing |
| `vote_removed` | -2 | User removes vote from your song |
| `song_suspended_clawback` | -5 | Your song suspended (5+ flags) |

### Transaction Safety

Points are awarded within a `db.transaction()`. Each event is recorded in `point_events` with a `ref_id` for deduplication. Points are clamped at 0 minimum.

## Achievement Types

| Type | Trigger | Rule | Repeatable |
|------|---------|------|------------|
| `early_bird` | `song_submitted` | First song added today | Daily |
| `genre_master` | `song_submitted` | 5+ distinct genres submitted | One-time |
| `streak_keeper` | `daily_reset` | 5+ consecutive active days | One-time |
| `crowd_pleaser` | `daily_reset` | Top vote-getter today | Daily |
| `hot_streak` | `daily_reset` | 3 consecutive songs ranked top-N by same user | Daily |
| `comeback_kid` | `daily_reset` | Song in bottom 50% at submission, ends at rank #1 | Daily |
| `dj_of_week` | `weekly_reset` | Top weekly points (Monday only) | Weekly |

### Achievement Metadata (from `@music-player/shared`)

Each achievement has `name`, `description`, `icon` (lucide-react), `color`, and `iconBg` for display.

## Streak Tracking

Streaks are updated during daily reset:

1. User submitted today + `last_active_date = yesterday` → increment `streak_days`
2. User submitted today + gap > 1 day → reset `streak_days = 1`
3. User did not submit today → reset `streak_days = 0`

Display threshold: `STREAK_DISPLAY_THRESHOLD = 3` (only show 3+ day streaks).

## Leaderboard

`getWeeklyLeaderboard()` returns top 20 users by points for the current ISO week (HCM timezone). Also supports monthly and all-time periods via route handlers.

## Dependencies

| Depends On | Purpose |
|------------|---------|
| c3-102 Database | Points, achievements, user data |

| Depended By | Purpose |
|-------------|---------|
| c3-101 HTTP API | Leaderboard and achievement endpoints |
| c3-107 Queue Engine | Award points on song events |
