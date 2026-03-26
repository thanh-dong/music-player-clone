# c3-206: Demo Mode

> Part of [C3-2: Web App](../README.md)

## Overview

| Aspect | Value |
|--------|-------|
| **Code Location** | `packages/web/src/lib/guided-demo-context.tsx`, `guided-demo-flows.ts`, `components/GuidedDemo*.tsx`, `lib/demo.ts` |
| **Tour Library** | driver.js |
| **Flows** | 6 guided tour flows |

Isolated demo environment with guided tours for product demonstrations. Combines server-side demo database isolation with client-side tour overlays using driver.js.

## Component Diagram

```mermaid
flowchart TB
    subgraph c3_206["c3-206: Demo Mode"]
        CONTEXT["GuidedDemoContext\n(state machine)"]
        FLOWS["GuidedDemoFlows\n(tour definitions)"]
        DRIVER["GuidedDemoDriver\n(driver.js overlay)"]
        PICKER["GuidedDemoFlowPicker\n(flow selector)"]
        BANNER["DemoBanner\n(mode indicator)"]
        DEMO_LIB["demo.ts\n(start/stop API)"]
    end

    DEVTOOL["DevTool Page"]
    APP_SHELL["App Shell (_app.tsx)"]

    DEVTOOL -->|"Start demo"| DEMO_LIB
    DEMO_LIB -->|"POST /internal/demo/start"| API["C3-1: API Server"]
    APP_SHELL --> BANNER
    APP_SHELL --> DRIVER
    PICKER --> CONTEXT
    CONTEXT --> DRIVER
    FLOWS --> DRIVER
```

## Demo Architecture

### Server Side (C3-1)

- **Start:** Resets in-memory SQLite DB, seeds with demo data (4 users, 13 songs), flags session as `is_demo = 1`
- **Request routing:** `authMiddleware()` detects `is_demo` and wraps handler in `runWithDb(demoDb)`
- **Socket.IO:** Demo clients join `"demo"` room, receive isolated events
- **Stop:** Clears `is_demo` flag, resumes normal operation

### Client Side (C3-2)

- **DemoBanner:** Yellow indicator showing demo mode is active
- **Socket.IO:** Reconnects with `?demo=true` for room-scoped events
- **Guided tours:** driver.js highlights page elements with popovers

## Guided Demo State Machine

```mermaid
statediagram-v2
    [*] --> Idle
    Idle --> PickerOpen: OPEN_PICKER
    PickerOpen --> Idle: CLOSE_PICKER
    PickerOpen --> FlowActive: START_FLOW
    FlowActive --> FlowActive: NEXT_STEP / PREV_STEP
    FlowActive --> Idle: EXIT
```

### State

| Field | Type | Description |
|-------|------|-------------|
| `isActive` | boolean | Tour currently running |
| `isPickerOpen` | boolean | Flow selector modal open |
| `activeFlow` | GuidedDemoFlow | Current tour |
| `stepIndex` | number | Current step in tour |
| `pickerSource` | string | Where picker was opened from |

Session persistence: selected flow stored in `sessionStorage` to survive hard reloads.

## Guided Tour Flows

| Flow ID | Name | Steps |
|---------|------|-------|
| `submit-song` | Submit a Song | URL input → preview → submit |
| `vote-on-songs` | Vote on Songs | Explain voting → upvote demo |
| `explore-leaderboard` | Explore Leaderboard | Navigate → rankings → achievements |
| `flag-a-song` | Flag a Song | Select song → flag modal → submit |
| `admin-flagged-songs` | Admin: Flagged Songs | Navigate → review → resolve |
| `admin-blacklist-genres` | Admin: Blacklist | Navigate → block genre/song |

### Step Features

| Feature | Description |
|---------|-------------|
| CSS selectors | Target elements via `data-demo-target` attribute |
| Popover position | Top, right, bottom, left |
| Route navigation | Auto-navigate to page if needed |
| `onActivate` | Callbacks (e.g., pre-fill form with demo data) |
| `allowInteraction` | Enable click-through on target element |

## Demo Data

| Entity | Count | Details |
|--------|-------|---------|
| Users | 4 | DJ Phoenix, Melody Queen, Bass Drop, Chill Vibes |
| Songs | 13 | Pre-configured with genres and statuses |
| Votes | Various | Song → voter mappings |
| Flags | Various | Flagged songs with reasons |
| Achievements | Pre-awarded | Demonstration badges |
| History | 1 day | Yesterday's snapshot |

## Dependencies

| Depends On | Purpose |
|------------|---------|
| c3-204 Pages | Tour targets on page elements |
| c3-205 UI Components | Demo banner, tour highlight targets |
| C3-1 API Server | Demo DB start/stop, isolated events |
