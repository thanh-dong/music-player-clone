# Complete Doodle Icon System Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** Replace all remaining lucide-react icons with custom SVG doodle components to achieve complete visual consistency with the Silentium brand.

**Architecture:** Create ~35 new doodle components organized in `icons/` (simplified, 16-20px) and `characters/` (character-style, 24px+) directories. Each doodle is a hand-crafted SVG with `currentColor` theming, CSS animations via Tailwind classes, and `aria-hidden="true"` for accessibility.

**Tech Stack:** React 19, TypeScript, Tailwind CSS v4, SVG

---

## Prerequisites

Before starting, load the code standards skill:

```bash
# Load music-player-standards skill for code conventions
```

Key patterns from existing doodles:
- Props interface: `{ className?: string }`
- SVG attributes: `viewBox`, `fill="none"`, `aria-hidden="true"`
- Theming: `currentColor` with `fillOpacity`/`strokeOpacity` for fills
- Animations: Tailwind classes like `animate-spin-slow`, `animate-bounce-excited`
- Colors: `text-accent-primary`, `text-accent-secondary` classes on elements
- Strokes: `strokeWidth="2"`, `strokeLinecap="round"`, `strokeLinejoin="round"`

---

## Task 1: Create Shared Types File

**Files:**
- Create: `packages/web/src/components/doodles/types.ts`

**Step 1: Write the types file**

```typescript
import type { ReactNode } from "react";

export interface DoodleProps {
  className?: string;
}

export interface IconDoodleProps extends DoodleProps {
  size?: "sm" | "md" | "lg";
  animate?: boolean;
}

export interface CharacterDoodleProps extends DoodleProps {
  animate?: boolean;
}
```

**Step 2: Commit**

```bash
git add packages/web/src/components/doodles/types.ts
git commit -m "feat(doodles): add shared types for doodle components"
```

---

## Task 2: Create Playback Control Doodles (Icons)

**Files:**
- Create: `packages/web/src/components/doodles/icons/PlayDoodle.tsx`
- Create: `packages/web/src/components/doodles/icons/PauseDoodle.tsx`
- Create: `packages/web/src/components/doodles/icons/SkipDoodle.tsx`
- Create: `packages/web/src/components/doodles/icons/StopDoodle.tsx`
- Create: `packages/web/src/components/doodles/icons/DiscDoodle.tsx`

**Step 1: Write PlayDoodle.tsx**

```typescript
import type { ReactNode } from "react";
import type { IconDoodleProps } from "../types.js";

export function PlayDoodle({
  className = "",
  size = "md",
  animate = false,
}: IconDoodleProps): ReactNode {
  const sizeClasses = {
    sm: "w-4 h-4",
    md: "w-5 h-5",
    lg: "w-6 h-6",
  };

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={`${sizeClasses[size]} ${className}`}
      aria-hidden="true"
    >
      {/* Play triangle with rounded corners */}
      <path
        d="M6 5.5 Q6 4 7.5 4.8 L18.5 10.3 Q20 11 20 12 Q20 13 18.5 13.7 L7.5 19.2 Q6 20 6 18.5 Z"
        fill="currentColor"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
        className={animate ? "animate-doodle-pulse" : ""}
      />
      {/* Tiny face - left eye */}
      <circle cx="10" cy="11" r="0.8" fill="white" fillOpacity="0.8" />
      {/* Tiny face - right eye */}
      <circle cx="10" cy="14" r="0.8" fill="white" fillOpacity="0.8" />
    </svg>
  );
}
```

**Step 2: Write PauseDoodle.tsx**

```typescript
import type { ReactNode } from "react";
import type { IconDoodleProps } from "../types.js";

export function PauseDoodle({
  className = "",
  size = "md",
  animate = false,
}: IconDoodleProps): ReactNode {
  const sizeClasses = {
    sm: "w-4 h-4",
    md: "w-5 h-5",
    lg: "w-6 h-6",
  };

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={`${sizeClasses[size]} ${className}`}
      aria-hidden="true"
    >
      {/* Left bar with rounded ends */}
      <rect
        x="6"
        y="5"
        width="4"
        height="14"
        rx="1.5"
        fill="currentColor"
        className={animate ? "animate-doodle-pulse" : ""}
      />
      {/* Right bar with rounded ends */}
      <rect
        x="14"
        y="5"
        width="4"
        height="14"
        rx="1.5"
        fill="currentColor"
        className={animate ? "animate-doodle-pulse" : ""}
      />
      {/* Tiny eyes on the bars */}
      <circle cx="8" cy="9" r="0.6" fill="white" fillOpacity="0.7" />
      <circle cx="16" cy="9" r="0.6" fill="white" fillOpacity="0.7" />
    </svg>
  );
}
```

**Step 3: Write SkipDoodle.tsx**

```typescript
import type { ReactNode } from "react";
import type { IconDoodleProps } from "../types.js";

export function SkipDoodle({
  className = "",
  size = "md",
  animate = false,
}: IconDoodleProps): ReactNode {
  const sizeClasses = {
    sm: "w-4 h-4",
    md: "w-5 h-5",
    lg: "w-6 h-6",
  };

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={`${sizeClasses[size]} ${className}`}
      aria-hidden="true"
    >
      {/* Triangle */}
      <path
        d="M6 6 Q6 4.5 7.5 5.3 L15 9.5 L15 6.5 Q15 5 16.5 5.8 L20.5 8.3 Q22 9 22 10.3 L22 13.7 Q22 15 20.5 15.7 L16.5 18.2 Q15 19 15 17.5 L15 14.5 L7.5 18.7 Q6 19.5 6 18 Z"
        fill="currentColor"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
        className={animate ? "animate-doodle-wiggle" : ""}
      />
      {/* Motion lines */}
      <path
        d="M3 8 L3 16"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeOpacity="0.5"
      />
    </svg>
  );
}
```

**Step 4: Write StopDoodle.tsx**

```typescript
import type { ReactNode } from "react";
import type { IconDoodleProps } from "../types.js";

export function StopDoodle({
  className = "",
  size = "md",
  animate = false,
}: IconDoodleProps): ReactNode {
  const sizeClasses = {
    sm: "w-4 h-4",
    md: "w-5 h-5",
    lg: "w-6 h-6",
  };

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={`${sizeClasses[size]} ${className}`}
      aria-hidden="true"
    >
      {/* Rounded square */}
      <rect
        x="5"
        y="5"
        width="14"
        height="14"
        rx="3"
        fill="currentColor"
        className={animate ? "animate-doodle-pulse" : ""}
      />
      {/* Tiny face */}
      <circle cx="10" cy="11" r="1" fill="white" fillOpacity="0.7" />
      <circle cx="14" cy="11" r="1" fill="white" fillOpacity="0.7" />
      <path
        d="M10 15 Q12 16 14 15"
        stroke="white"
        strokeWidth="1"
        strokeLinecap="round"
        fill="none"
        opacity="0.7"
      />
    </svg>
  );
}
```

**Step 5: Write DiscDoodle.tsx**

```typescript
import type { ReactNode } from "react";
import type { IconDoodleProps } from "../types.js";

export function DiscDoodle({
  className = "",
  size = "md",
  animate = false,
}: IconDoodleProps): ReactNode {
  const sizeClasses = {
    sm: "w-4 h-4",
    md: "w-5 h-5",
    lg: "w-6 h-6",
  };

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={`${sizeClasses[size]} ${animate ? "animate-spin-slow" : ""} ${className}`}
      aria-hidden="true"
    >
      {/* Outer circle */}
      <circle
        cx="12"
        cy="12"
        r="9"
        fill="currentColor"
        fillOpacity="0.15"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      {/* Groove */}
      <circle
        cx="12"
        cy="12"
        r="6"
        stroke="currentColor"
        strokeWidth="1"
        strokeOpacity="0.3"
        fill="none"
      />
      {/* Center */}
      <circle cx="12" cy="12" r="2.5" fill="currentColor" />
    </svg>
  );
}
```

**Step 6: Commit**

```bash
git add packages/web/src/components/doodles/icons/
git commit -m "feat(doodles): add playback control doodles (Play, Pause, Skip, Stop, Disc)"
```

---

## Task 3: Create Volume/Audio Doodles (Icons)

**Files:**
- Create: `packages/web/src/components/doodles/icons/VolumeOffDoodle.tsx`
- Create: `packages/web/src/components/doodles/icons/VolumeLowDoodle.tsx`
- Create: `packages/web/src/components/doodles/icons/VolumeHighDoodle.tsx`
- Create: `packages/web/src/components/doodles/icons/HeadphonesDoodle.tsx`
- Create: `packages/web/src/components/doodles/icons/MuteBellDoodle.tsx`

**Step 1: Write VolumeOffDoodle.tsx**

```typescript
import type { ReactNode } from "react";
import type { IconDoodleProps } from "../types.js";

export function VolumeOffDoodle({
  className = "",
  size = "md",
}: IconDoodleProps): ReactNode {
  const sizeClasses = {
    sm: "w-4 h-4",
    md: "w-5 h-5",
    lg: "w-6 h-6",
  };

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={`${sizeClasses[size]} ${className}`}
      aria-hidden="true"
    >
      {/* Speaker body */}
      <path
        d="M4 9 Q4 8 5 8 L8 8 L12 5 Q13 4 13 5.5 L13 18.5 Q13 20 12 19 L8 16 L5 16 Q4 16 4 15 Z"
        fill="currentColor"
        fillOpacity="0.2"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      {/* X mark */}
      <path
        d="M16 9 L21 15 M21 9 L16 15"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}
```

**Step 2: Write VolumeLowDoodle.tsx**

```typescript
import type { ReactNode } from "react";
import type { IconDoodleProps } from "../types.js";

export function VolumeLowDoodle({
  className = "",
  size = "md",
}: IconDoodleProps): ReactNode {
  const sizeClasses = {
    sm: "w-4 h-4",
    md: "w-5 h-5",
    lg: "w-6 h-6",
  };

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={`${sizeClasses[size]} ${className}`}
      aria-hidden="true"
    >
      {/* Speaker body */}
      <path
        d="M4 9 Q4 8 5 8 L8 8 L12 5 Q13 4 13 5.5 L13 18.5 Q13 20 12 19 L8 16 L5 16 Q4 16 4 15 Z"
        fill="currentColor"
        fillOpacity="0.2"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      {/* Single wave */}
      <path
        d="M16 10 Q18 12 16 14"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        fill="none"
      />
    </svg>
  );
}
```

**Step 3: Write VolumeHighDoodle.tsx**

```typescript
import type { ReactNode } from "react";
import type { IconDoodleProps } from "../types.js";

export function VolumeHighDoodle({
  className = "",
  size = "md",
}: IconDoodleProps): ReactNode {
  const sizeClasses = {
    sm: "w-4 h-4",
    md: "w-5 h-5",
    lg: "w-6 h-6",
  };

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={`${sizeClasses[size]} ${className}`}
      aria-hidden="true"
    >
      {/* Speaker body */}
      <path
        d="M4 9 Q4 8 5 8 L8 8 L12 5 Q13 4 13 5.5 L13 18.5 Q13 20 12 19 L8 16 L5 16 Q4 16 4 15 Z"
        fill="currentColor"
        fillOpacity="0.2"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      {/* Two waves */}
      <path
        d="M16 9.5 Q19 12 16 14.5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        fill="none"
      />
      <path
        d="M19 7.5 Q23 12 19 16.5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        fill="none"
        strokeOpacity="0.6"
      />
    </svg>
  );
}
```

**Step 4: Write HeadphonesDoodle.tsx**

```typescript
import type { ReactNode } from "react";
import type { IconDoodleProps } from "../types.js";

export function HeadphonesDoodle({
  className = "",
  size = "md",
}: IconDoodleProps): ReactNode {
  const sizeClasses = {
    sm: "w-4 h-4",
    md: "w-5 h-5",
    lg: "w-6 h-6",
  };

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={`${sizeClasses[size]} ${className}`}
      aria-hidden="true"
    >
      {/* Headband */}
      <path
        d="M4 14 Q4 4 12 4 Q20 4 20 14"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
      />
      {/* Left ear cup */}
      <rect
        x="3"
        y="12"
        width="5"
        height="8"
        rx="2"
        fill="currentColor"
        fillOpacity="0.2"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      {/* Right ear cup */}
      <rect
        x="16"
        y="12"
        width="5"
        height="8"
        rx="2"
        fill="currentColor"
        fillOpacity="0.2"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      {/* Tiny face on left cup */}
      <circle cx="5.5" cy="16" r="0.8" fill="currentColor" />
      {/* Tiny face on right cup */}
      <circle cx="18.5" cy="16" r="0.8" fill="currentColor" />
    </svg>
  );
}
```

**Step 5: Write MuteBellDoodle.tsx**

```typescript
import type { ReactNode } from "react";
import type { IconDoodleProps } from "../types.js";

export function MuteBellDoodle({
  className = "",
  size = "md",
}: IconDoodleProps): ReactNode {
  const sizeClasses = {
    sm: "w-4 h-4",
    md: "w-5 h-5",
    lg: "w-6 h-6",
  };

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={`${sizeClasses[size]} ${className}`}
      aria-hidden="true"
    >
      {/* Bell body */}
      <path
        d="M12 3 Q16 3 16 8 L16 14 L19 17 Q19.5 17.5 18.5 17.5 L5.5 17.5 Q4.5 17.5 5 17 L8 14 L8 8 Q8 3 12 3"
        fill="currentColor"
        fillOpacity="0.2"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      {/* Bell clapper */}
      <circle cx="12" cy="19" r="1.5" fill="currentColor" />
      {/* Slash */}
      <path
        d="M4 5 L20 19"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}
```

**Step 6: Commit**

```bash
git add packages/web/src/components/doodles/icons/
git commit -m "feat(doodles): add volume and audio doodles (VolumeOff, VolumeLow, VolumeHigh, Headphones, MuteBell)"
```

---

## Task 4: Create Navigation Doodles (Characters)

**Files:**
- Create: `packages/web/src/components/doodles/characters/DashboardDoodle.tsx`
- Create: `packages/web/src/components/doodles/characters/HistoryDoodle.tsx`
- Create: `packages/web/src/components/doodles/characters/SettingsDoodle.tsx`
- Create: `packages/web/src/components/doodles/characters/FlaskDoodle.tsx`
- Create: `packages/web/src/components/doodles/characters/LogoutDoodle.tsx`

**Step 1: Write DashboardDoodle.tsx**

```typescript
import type { ReactNode } from "react";
import type { CharacterDoodleProps } from "../types.js";

export function DashboardDoodle({
  className = "",
  animate = true,
}: CharacterDoodleProps): ReactNode {
  return (
    <svg
      viewBox="0 0 100 120"
      fill="none"
      className={`w-6 h-6 ${animate ? "animate-bounce-gentle" : ""} ${className}`}
      aria-hidden="true"
    >
      {/* Stage/screen body */}
      <rect
        x="15"
        y="20"
        width="70"
        height="50"
        rx="6"
        fill="currentColor"
        fillOpacity="0.15"
        stroke="currentColor"
        strokeWidth="2.5"
      />
      {/* Screen content - mini equalizer */}
      <rect x="25" y="35" width="8" height="20" rx="2" fill="currentColor" fillOpacity="0.4" />
      <rect x="38" y="30" width="8" height="30" rx="2" fill="currentColor" fillOpacity="0.4" />
      <rect x="51" y="40" width="8" height="15" rx="2" fill="currentColor" fillOpacity="0.4" />
      <rect x="64" y="32" width="8" height="25" rx="2" fill="currentColor" fillOpacity="0.4" />

      {/* Left eye */}
      <circle cx="38" cy="55" r="2.5" fill="currentColor" />
      {/* Right eye */}
      <circle cx="62" cy="55" r="2.5" fill="currentColor" />
      {/* Smile */}
      <path
        d="M42 62 Q50 68 58 62"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
      />

      {/* Little legs */}
      <path
        d="M35 70 Q32 85 28 95"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <ellipse cx="26" cy="98" rx="4" ry="2.5" fill="currentColor" />
      <path
        d="M65 70 Q68 85 72 95"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <ellipse cx="74" cy="98" rx="4" ry="2.5" fill="currentColor" />
    </svg>
  );
}
```

**Step 2: Write HistoryDoodle.tsx**

```typescript
import type { ReactNode } from "react";
import type { CharacterDoodleProps } from "../types.js";

export function HistoryDoodle({
  className = "",
  animate = true,
}: CharacterDoodleProps): ReactNode {
  return (
    <svg
      viewBox="0 0 100 120"
      fill="none"
      className={`w-6 h-6 ${animate ? "animate-sway" : ""} ${className}`}
      aria-hidden="true"
    >
      {/* Clock body */}
      <circle
        cx="50"
        cy="50"
        r="35"
        fill="currentColor"
        fillOpacity="0.15"
        stroke="currentColor"
        strokeWidth="2.5"
      />
      {/* Clock face */}
      <circle cx="50" cy="50" r="28" fill="none" stroke="currentColor" strokeWidth="1" strokeOpacity="0.2" />
      {/* Clock hands */}
      <path
        d="M50 50 L50 28"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      <path
        d="M50 50 L66 58"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      {/* Center dot */}
      <circle cx="50" cy="50" r="3" fill="currentColor" />

      {/* Eyes on the clock */}
      <circle cx="40" cy="40" r="2" fill="currentColor" />
      <circle cx="60" cy="40" r="2" fill="currentColor" />
      {/* Smile */}
      <path
        d="M42 48 Q50 54 58 48"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        fill="none"
      />

      {/* Little legs */}
      <path
        d="M35 82 Q30 95 25 105"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <ellipse cx="23" cy="108" rx="4" ry="2.5" fill="currentColor" />
      <path
        d="M65 82 Q70 95 75 105"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <ellipse cx="77" cy="108" rx="4" ry="2.5" fill="currentColor" />
    </svg>
  );
}
```

**Step 3: Write SettingsDoodle.tsx**

```typescript
import type { ReactNode } from "react";
import type { CharacterDoodleProps } from "../types.js";

export function SettingsDoodle({
  className = "",
  animate = true,
}: CharacterDoodleProps): ReactNode {
  return (
    <svg
      viewBox="0 0 100 120"
      fill="none"
      className={`w-6 h-6 ${animate ? "animate-spin-slow" : ""} ${className}`}
      aria-hidden="true"
    >
      {/* Gear body */}
      <circle
        cx="50"
        cy="50"
        r="25"
        fill="currentColor"
        fillOpacity="0.15"
        stroke="currentColor"
        strokeWidth="2.5"
      />
      {/* Gear teeth */}
      <rect x="46" y="15" width="8" height="10" rx="2" fill="currentColor" />
      <rect x="46" y="75" width="8" height="10" rx="2" fill="currentColor" />
      <rect x="15" y="46" width="10" height="8" rx="2" fill="currentColor" />
      <rect x="75" y="46" width="10" height="8" rx="2" fill="currentColor" />
      {/* Diagonal teeth */}
      <rect x="24" y="24" width="8" height="10" rx="2" fill="currentColor" transform="rotate(-45 28 29)" />
      <rect x="68" y="24" width="8" height="10" rx="2" fill="currentColor" transform="rotate(45 72 29)" />
      <rect x="24" y="66" width="8" height="10" rx="2" fill="currentColor" transform="rotate(45 28 71)" />
      <rect x="68" y="66" width="8" height="10" rx="2" fill="currentColor" transform="rotate(-45 72 71)" />

      {/* Center hole with face */}
      <circle cx="50" cy="50" r="10" fill="currentColor" fillOpacity="0.25" />
      <circle cx="46" cy="48" r="1.5" fill="currentColor" />
      <circle cx="54" cy="48" r="1.5" fill="currentColor" />
      <path
        d="M47 53 Q50 55 53 53"
        stroke="currentColor"
        strokeWidth="1"
        strokeLinecap="round"
        fill="none"
      />

      {/* Wrench arm */}
      <path
        d="M75 65 Q85 75 90 85"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        fill="none"
      />
      {/* Wrench head */}
      <path
        d="M86 80 L94 88 M94 80 L86 88"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
    </svg>
  );
}
```

**Step 4: Write FlaskDoodle.tsx**

```typescript
import type { ReactNode } from "react";
import type { CharacterDoodleProps } from "../types.js";

export function FlaskDoodle({
  className = "",
  animate = true,
}: CharacterDoodleProps): ReactNode {
  return (
    <svg
      viewBox="0 0 100 120"
      fill="none"
      className={`w-6 h-6 ${className}`}
      aria-hidden="true"
    >
      {/* Flask neck */}
      <path
        d="M40 15 L40 35 L25 70 Q20 80 30 85 L70 85 Q80 80 75 70 L60 35 L60 15"
        fill="currentColor"
        fillOpacity="0.15"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      {/* Flask rim */}
      <rect x="35" y="10" width="30" height="8" rx="2" fill="currentColor" fillOpacity="0.3" stroke="currentColor" strokeWidth="2" />

      {/* Bubbles inside */}
      <circle cx="45" cy="70" r="4" fill="currentColor" fillOpacity="0.4" className={animate ? "animate-float" : ""} />
      <circle cx="55" cy="60" r="3" fill="currentColor" fillOpacity="0.4" className={animate ? "animate-float" : ""} style={{ animationDelay: "0.5s" }} />
      <circle cx="50" cy="75" r="2.5" fill="currentColor" fillOpacity="0.4" className={animate ? "animate-float" : ""} style={{ animationDelay: "1s" }} />

      {/* Face on flask */}
      <circle cx="43" cy="45" r="2" fill="currentColor" />
      <circle cx="57" cy="45" r="2" fill="currentColor" />
      <path
        d="M45 52 Q50 56 55 52"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        fill="none"
      />

      {/* Little legs */}
      <path
        d="M35 85 Q30 98 25 108"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <ellipse cx="23" cy="111" rx="4" ry="2.5" fill="currentColor" />
      <path
        d="M65 85 Q70 98 75 108"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <ellipse cx="77" cy="111" rx="4" ry="2.5" fill="currentColor" />
    </svg>
  );
}
```

**Step 5: Write LogoutDoodle.tsx**

```typescript
import type { ReactNode } from "react";
import type { CharacterDoodleProps } from "../types.js";

export function LogoutDoodle({
  className = "",
  animate = true,
}: CharacterDoodleProps): ReactNode {
  return (
    <svg
      viewBox="0 0 100 120"
      fill="none"
      className={`w-6 h-6 ${className}`}
      aria-hidden="true"
    >
      {/* Door frame */}
      <rect
        x="20"
        y="20"
        width="50"
        height="70"
        rx="4"
        fill="currentColor"
        fillOpacity="0.1"
        stroke="currentColor"
        strokeWidth="2.5"
      />
      {/* Door opening */}
      <rect
        x="28"
        y="28"
        width="34"
        height="54"
        rx="2"
        fill="currentColor"
        fillOpacity="0.05"
      />

      {/* Door handle */}
      <circle cx="55" cy="55" r="3" fill="currentColor" />

      {/* Waving hand character */}
      <g className={animate ? "animate-dance" : ""}>
        {/* Hand palm */}
        <circle cx="78" cy="55" r="12" fill="currentColor" fillOpacity="0.2" stroke="currentColor" strokeWidth="2" />
        {/* Fingers */}
        <ellipse cx="78" cy="38" rx="3" ry="6" fill="currentColor" />
        <ellipse cx="68" cy="42" rx="3" ry="5" fill="currentColor" transform="rotate(-30 68 42)" />
        <ellipse cx="88" cy="42" rx="3" ry="5" fill="currentColor" transform="rotate(30 88 42)" />
        <ellipse cx="65" cy="52" rx="2.5" ry="4" fill="currentColor" transform="rotate(-60 65 52)" />
        <ellipse cx="91" cy="52" rx="2.5" ry="4" fill="currentColor" transform="rotate(60 91 52)" />

        {/* Face on hand */}
        <circle cx="75" cy="52" r="1.5" fill="currentColor" />
        <circle cx="81" cy="52" r="1.5" fill="currentColor" />
        <path
          d="M75 58 Q78 60 81 58"
          stroke="currentColor"
          strokeWidth="1"
          strokeLinecap="round"
          fill="none"
        />
      </g>
    </svg>
  );
}
```

**Step 6: Commit**

```bash
git add packages/web/src/components/doodles/characters/
git commit -m "feat(doodles): add navigation character doodles (Dashboard, History, Settings, Flask, Logout)"
```

---

## Task 5: Create Voting Doodles (Icons)

**Files:**
- Create: `packages/web/src/components/doodles/icons/ChevronUpDoodle.tsx`
- Create: `packages/web/src/components/doodles/icons/ChevronDownDoodle.tsx`
- Create: `packages/web/src/components/doodles/icons/SortDoodle.tsx`

**Step 1: Write ChevronUpDoodle.tsx**

```typescript
import type { ReactNode } from "react";
import type { IconDoodleProps } from "../types.js";

export function ChevronUpDoodle({
  className = "",
  size = "md",
}: IconDoodleProps): ReactNode {
  const sizeClasses = {
    sm: "w-4 h-4",
    md: "w-5 h-5",
    lg: "w-6 h-6",
  };

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={`${sizeClasses[size]} ${className}`}
      aria-hidden="true"
    >
      {/* Hand-drawn chevron up */}
      <path
        d="M4 16 Q4 14.5 5.5 13.5 L11 8.5 Q12 7.5 13 8.5 L18.5 13.5 Q20 14.5 20 16"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
      />
      {/* Little sparkle at top */}
      <circle cx="12" cy="5" r="1" fill="currentColor" opacity="0.5" />
    </svg>
  );
}
```

**Step 2: Write ChevronDownDoodle.tsx**

```typescript
import type { ReactNode } from "react";
import type { IconDoodleProps } from "../types.js";

export function ChevronDownDoodle({
  className = "",
  size = "md",
}: IconDoodleProps): ReactNode {
  const sizeClasses = {
    sm: "w-4 h-4",
    md: "w-5 h-5",
    lg: "w-6 h-6",
  };

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={`${sizeClasses[size]} ${className}`}
      aria-hidden="true"
    >
      {/* Hand-drawn chevron down */}
      <path
        d="M4 8 Q4 9.5 5.5 10.5 L11 15.5 Q12 16.5 13 15.5 L18.5 10.5 Q20 9.5 20 8"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
      />
      {/* Little sparkle at bottom */}
      <circle cx="12" cy="19" r="1" fill="currentColor" opacity="0.5" />
    </svg>
  );
}
```

**Step 3: Write SortDoodle.tsx**

```typescript
import type { ReactNode } from "react";
import type { IconDoodleProps } from "../types.js";

export function SortDoodle({
  className = "",
  size = "md",
}: IconDoodleProps): ReactNode {
  const sizeClasses = {
    sm: "w-4 h-4",
    md: "w-5 h-5",
    lg: "w-6 h-6",
  };

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={`${sizeClasses[size]} ${className}`}
      aria-hidden="true"
    >
      {/* Up arrow */}
      <path
        d="M8 16 L8 6 M8 6 L4 10 M8 6 L12 10"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Down arrow */}
      <path
        d="M16 8 L16 18 M16 18 L12 14 M16 18 L20 14"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity="0.6"
      />
    </svg>
  );
}
```

**Step 4: Commit**

```bash
git add packages/web/src/components/doodles/icons/
git commit -m "feat(doodles): add voting control doodles (ChevronUp, ChevronDown, Sort)"
```

---

## Task 6: Create Action Doodles (Icons)

**Files:**
- Create: `packages/web/src/components/doodles/icons/PlusDoodle.tsx`
- Create: `packages/web/src/components/doodles/icons/LinkDoodle.tsx`
- Create: `packages/web/src/components/doodles/icons/CheckDoodle.tsx`
- Create: `packages/web/src/components/doodles/icons/PencilDoodle.tsx`
- Create: `packages/web/src/components/doodles/icons/TrashDoodle.tsx`

**Step 1: Write PlusDoodle.tsx**

```typescript
import type { ReactNode } from "react";
import type { IconDoodleProps } from "../types.js";

export function PlusDoodle({
  className = "",
  size = "md",
}: IconDoodleProps): ReactNode {
  const sizeClasses = {
    sm: "w-4 h-4",
    md: "w-5 h-5",
    lg: "w-6 h-6",
  };

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={`${sizeClasses[size]} ${className}`}
      aria-hidden="true"
    >
      {/* Plus with rounded ends */}
      <path
        d="M12 4 L12 20 M4 12 L20 12"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      {/* Sparkles */}
      <path d="M18 4 L18 7 M16.5 5.5 L19.5 5.5" stroke="currentColor" strokeWidth="1" strokeLinecap="round" opacity="0.5" />
      <circle cx="5" cy="6" r="1" fill="currentColor" opacity="0.4" />
    </svg>
  );
}
```

**Step 2: Write LinkDoodle.tsx**

```typescript
import type { ReactNode } from "react";
import type { IconDoodleProps } from "../types.js";

export function LinkDoodle({
  className = "",
  size = "md",
}: IconDoodleProps): ReactNode {
  const sizeClasses = {
    sm: "w-4 h-4",
    md: "w-5 h-5",
    lg: "w-6 h-6",
  };

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={`${sizeClasses[size]} ${className}`}
      aria-hidden="true"
    >
      {/* Chain link - first loop */}
      <path
        d="M8 11 Q8 8 11 8 L13 8 Q16 8 16 11 L16 12"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
      />
      {/* Chain link - second loop */}
      <path
        d="M16 13 Q16 16 13 16 L11 16 Q8 16 8 13 L8 12"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
      />
      {/* Connection point */}
      <circle cx="12" cy="12" r="1.5" fill="currentColor" />
    </svg>
  );
}
```

**Step 3: Write CheckDoodle.tsx**

```typescript
import type { ReactNode } from "react";
import type { IconDoodleProps } from "../types.js";

export function CheckDoodle({
  className = "",
  size = "md",
  animate = false,
}: IconDoodleProps): ReactNode {
  const sizeClasses = {
    sm: "w-4 h-4",
    md: "w-5 h-5",
    lg: "w-6 h-6",
  };

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={`${sizeClasses[size]} ${animate ? "animate-doodle-bounce" : ""} ${className}`}
      aria-hidden="true"
    >
      {/* Checkmark with bounce */}
      <path
        d="M4 12 Q4 12 8 16 L20 6"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
      {/* Little sparkle */}
      <circle cx="20" cy="6" r="1.5" fill="currentColor" opacity="0.6" />
    </svg>
  );
}
```

**Step 4: Write PencilDoodle.tsx**

```typescript
import type { ReactNode } from "react";
import type { IconDoodleProps } from "../types.js";

export function PencilDoodle({
  className = "",
  size = "md",
}: IconDoodleProps): ReactNode {
  const sizeClasses = {
    sm: "w-4 h-4",
    md: "w-5 h-5",
    lg: "w-6 h-6",
  };

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={`${sizeClasses[size]} ${className}`}
      aria-hidden="true"
    >
      {/* Pencil body */}
      <path
        d="M4 20 L4 16 L15 5 L19 9 L8 20 Z"
        fill="currentColor"
        fillOpacity="0.2"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      {/* Pencil tip */}
      <path
        d="M4 20 L7 17 L4 16 Z"
        fill="currentColor"
      />
      {/* Eraser */}
      <path
        d="M15 5 L17 3 Q18 2 19 3 L21 5 Q22 6 21 7 L19 9"
        fill="currentColor"
        fillOpacity="0.3"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      {/* Tiny face */}
      <circle cx="10" cy="12" r="0.8" fill="currentColor" />
      <circle cx="13" cy="9" r="0.8" fill="currentColor" />
    </svg>
  );
}
```

**Step 5: Write TrashDoodle.tsx**

```typescript
import type { ReactNode } from "react";
import type { IconDoodleProps } from "../types.js";

export function TrashDoodle({
  className = "",
  size = "md",
}: IconDoodleProps): ReactNode {
  const sizeClasses = {
    sm: "w-4 h-4",
    md: "w-5 h-5",
    lg: "w-6 h-6",
  };

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={`${sizeClasses[size]} ${className}`}
      aria-hidden="true"
    >
      {/* Trash lid */}
      <path
        d="M3 6 L21 6 M8 6 L8 4 Q8 3 9 3 L15 3 Q16 3 16 4 L16 6"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        fill="none"
      />
      {/* Trash body */}
      <path
        d="M5 6 L6 20 Q6 21 7 21 L17 21 Q18 21 18 20 L19 6"
        fill="currentColor"
        fillOpacity="0.15"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      {/* Face on trash */}
      <circle cx="10" cy="14" r="1" fill="currentColor" />
      <circle cx="14" cy="14" r="1" fill="currentColor" />
      <path
        d="M10 17 Q12 16 14 17"
        stroke="currentColor"
        strokeWidth="1"
        strokeLinecap="round"
        fill="none"
      />
      {/* Lines inside */}
      <path d="M9 10 L9 18 M12 10 L12 18 M15 10 L15 18" stroke="currentColor" strokeWidth="1" strokeOpacity="0.3" />
    </svg>
  );
}
```

**Step 6: Commit**

```bash
git add packages/web/src/components/doodles/icons/
git commit -m "feat(doodles): add action doodles (Plus, Link, Check, Pencil, Trash)"
```

---

## Task 7: Create More Action Doodles (Icons)

**Files:**
- Create: `packages/web/src/components/doodles/icons/BanDoodle.tsx`
- Create: `packages/web/src/components/doodles/icons/FlagDoodle.tsx`
- Create: `packages/web/src/components/doodles/icons/MoreDoodle.tsx`
- Create: `packages/web/src/components/doodles/icons/GripDoodle.tsx`

**Step 1: Write BanDoodle.tsx**

```typescript
import type { ReactNode } from "react";
import type { IconDoodleProps } from "../types.js";

export function BanDoodle({
  className = "",
  size = "md",
}: IconDoodleProps): ReactNode {
  const sizeClasses = {
    sm: "w-4 h-4",
    md: "w-5 h-5",
    lg: "w-6 h-6",
  };

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={`${sizeClasses[size]} ${className}`}
      aria-hidden="true"
    >
      {/* Circle */}
      <circle
        cx="12"
        cy="12"
        r="9"
        fill="currentColor"
        fillOpacity="0.15"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      {/* Slash */}
      <path
        d="M5 5 L19 19"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}
```

**Step 2: Write FlagDoodle.tsx**

```typescript
import type { ReactNode } from "react";
import type { IconDoodleProps } from "../types.js";

export function FlagDoodle({
  className = "",
  size = "md",
  animate = false,
}: IconDoodleProps): ReactNode {
  const sizeClasses = {
    sm: "w-4 h-4",
    md: "w-5 h-5",
    lg: "w-6 h-6",
  };

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={`${sizeClasses[size]} ${className}`}
      aria-hidden="true"
    >
      {/* Flag pole */}
      <path
        d="M5 4 L5 21"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      {/* Flag waving */}
      <path
        d="M5 5 Q12 3 19 5 L19 14 Q12 12 5 14 Z"
        fill="currentColor"
        fillOpacity="0.2"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
        className={animate ? "animate-doodle-wiggle" : ""}
      />
    </svg>
  );
}
```

**Step 3: Write MoreDoodle.tsx**

```typescript
import type { ReactNode } from "react";
import type { IconDoodleProps } from "../types.js";

export function MoreDoodle({
  className = "",
  size = "md",
}: IconDoodleProps): ReactNode {
  const sizeClasses = {
    sm: "w-4 h-4",
    md: "w-5 h-5",
    lg: "w-6 h-6",
  };

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={`${sizeClasses[size]} ${className}`}
      aria-hidden="true"
    >
      {/* Three dancing dots */}
      <circle cx="6" cy="12" r="2" fill="currentColor" className="animate-bounce-gentle" />
      <circle cx="12" cy="12" r="2" fill="currentColor" className="animate-bounce-gentle" style={{ animationDelay: "0.2s" }} />
      <circle cx="18" cy="12" r="2" fill="currentColor" className="animate-bounce-gentle" style={{ animationDelay: "0.4s" }} />
    </svg>
  );
}
```

**Step 4: Write GripDoodle.tsx**

```typescript
import type { ReactNode } from "react";
import type { IconDoodleProps } from "../types.js";

export function GripDoodle({
  className = "",
  size = "md",
}: IconDoodleProps): ReactNode {
  const sizeClasses = {
    sm: "w-4 h-4",
    md: "w-5 h-5",
    lg: "w-6 h-6",
  };

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={`${sizeClasses[size]} ${className}`}
      aria-hidden="true"
    >
      {/* Dotted grip pattern */}
      <circle cx="8" cy="6" r="1.5" fill="currentColor" />
      <circle cx="16" cy="6" r="1.5" fill="currentColor" />
      <circle cx="8" cy="12" r="1.5" fill="currentColor" />
      <circle cx="16" cy="12" r="1.5" fill="currentColor" />
      <circle cx="8" cy="18" r="1.5" fill="currentColor" />
      <circle cx="16" cy="18" r="1.5" fill="currentColor" />
    </svg>
  );
}
```

**Step 5: Commit**

```bash
git add packages/web/src/components/doodles/icons/
git commit -m "feat(doodles): add more action doodles (Ban, Flag, More, Grip)"
```

---

## Task 8: Create UI Control Doodles (Icons)

**Files:**
- Create: `packages/web/src/components/doodles/icons/MenuDoodle.tsx`
- Create: `packages/web/src/components/doodles/icons/SlidersDoodle.tsx`
- Create: `packages/web/src/components/doodles/icons/ChevronLeftDoodle.tsx`
- Create: `packages/web/src/components/doodles/icons/ExternalDoodle.tsx`
- Create: `packages/web/src/components/doodles/icons/CloseDoodle.tsx`

**Step 1: Write MenuDoodle.tsx**

```typescript
import type { ReactNode } from "react";
import type { IconDoodleProps } from "../types.js";

export function MenuDoodle({
  className = "",
  size = "md",
}: IconDoodleProps): ReactNode {
  const sizeClasses = {
    sm: "w-4 h-4",
    md: "w-5 h-5",
    lg: "w-6 h-6",
  };

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={`${sizeClasses[size]} ${className}`}
      aria-hidden="true"
    >
      {/* Three wavy lines */}
      <path
        d="M4 6 Q12 7 20 6"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
      />
      <path
        d="M4 12 Q12 13 20 12"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
      />
      <path
        d="M4 18 Q12 19 20 18"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
      />
    </svg>
  );
}
```

**Step 2: Write SlidersDoodle.tsx**

```typescript
import type { ReactNode } from "react";
import type { IconDoodleProps } from "../types.js";

export function SlidersDoodle({
  className = "",
  size = "md",
}: IconDoodleProps): ReactNode {
  const sizeClasses = {
    sm: "w-4 h-4",
    md: "w-5 h-5",
    lg: "w-6 h-6",
  };

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={`${sizeClasses[size]} ${className}`}
      aria-hidden="true"
    >
      {/* First slider */}
      <path d="M6 4 L6 20" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="6" cy="10" r="2.5" fill="currentColor" />
      {/* Second slider */}
      <path d="M18 4 L18 20" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="18" cy="15" r="2.5" fill="currentColor" />
    </svg>
  );
}
```

**Step 3: Write ChevronLeftDoodle.tsx**

```typescript
import type { ReactNode } from "react";
import type { IconDoodleProps } from "../types.js";

export function ChevronLeftDoodle({
  className = "",
  size = "md",
}: IconDoodleProps): ReactNode {
  const sizeClasses = {
    sm: "w-4 h-4",
    md: "w-5 h-5",
    lg: "w-6 h-6",
  };

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={`${sizeClasses[size]} ${className}`}
      aria-hidden="true"
    >
      <path
        d="M16 4 Q16 5.5 14.5 6.5 L9 11.5 Q8 12.5 9 13.5 L14.5 18.5 Q16 19.5 16 21"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
      />
    </svg>
  );
}
```

**Step 4: Write ExternalDoodle.tsx**

```typescript
import type { ReactNode } from "react";
import type { IconDoodleProps } from "../types.js";

export function ExternalDoodle({
  className = "",
  size = "md",
}: IconDoodleProps): ReactNode {
  const sizeClasses = {
    sm: "w-4 h-4",
    md: "w-5 h-5",
    lg: "w-6 h-6",
  };

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={`${sizeClasses[size]} ${className}`}
      aria-hidden="true"
    >
      {/* Box */}
      <path
        d="M4 8 Q4 4 8 4 L14 4"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        fill="none"
      />
      <path
        d="M4 8 L4 18 Q4 20 6 20 L16 20 Q18 20 18 18 L18 14"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        fill="none"
      />
      {/* Arrow */}
      <path
        d="M12 12 L20 4 M20 4 L20 10 M20 4 L14 4"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
```

**Step 5: Write CloseDoodle.tsx**

```typescript
import type { ReactNode } from "react";
import type { IconDoodleProps } from "../types.js";

export function CloseDoodle({
  className = "",
  size = "md",
}: IconDoodleProps): ReactNode {
  const sizeClasses = {
    sm: "w-4 h-4",
    md: "w-5 h-5",
    lg: "w-6 h-6",
  };

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={`${sizeClasses[size]} ${className}`}
      aria-hidden="true"
    >
      {/* X with rounded ends */}
      <path
        d="M5 5 L19 19 M19 5 L5 19"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}
```

**Step 6: Commit**

```bash
git add packages/web/src/components/doodles/icons/
git commit -m "feat(doodles): add UI control doodles (Menu, Sliders, ChevronLeft, External, Close)"
```

---

## Task 9: Create Remaining UI Doodles (Icons)

**Files:**
- Create: `packages/web/src/components/doodles/icons/RefreshDoodle.tsx`
- Create: `packages/web/src/components/doodles/icons/AlertDoodle.tsx`
- Create: `packages/web/src/components/doodles/icons/ShieldCheckDoodle.tsx`

**Step 1: Write RefreshDoodle.tsx**

```typescript
import type { ReactNode } from "react";
import type { IconDoodleProps } from "../types.js";

export function RefreshDoodle({
  className = "",
  size = "md",
  animate = false,
}: IconDoodleProps): ReactNode {
  const sizeClasses = {
    sm: "w-4 h-4",
    md: "w-5 h-5",
    lg: "w-6 h-6",
  };

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={`${sizeClasses[size]} ${animate ? "animate-spin-slow" : ""} ${className}`}
      aria-hidden="true"
    >
      {/* Circular arrow */}
      <path
        d="M4 12 Q4 6 9 4.5 Q14 3 17 7"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
      />
      <path
        d="M20 12 Q20 18 15 19.5 Q10 21 7 17"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
      />
      {/* Arrow head */}
      <path
        d="M17 7 L17 3 L13 4"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
```

**Step 2: Write AlertDoodle.tsx**

```typescript
import type { ReactNode } from "react";
import type { IconDoodleProps } from "../types.js";

export function AlertDoodle({
  className = "",
  size = "md",
}: IconDoodleProps): ReactNode {
  const sizeClasses = {
    sm: "w-4 h-4",
    md: "w-5 h-5",
    lg: "w-6 h-6",
  };

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={`${sizeClasses[size]} ${className}`}
      aria-hidden="true"
    >
      {/* Circle */}
      <circle
        cx="12"
        cy="12"
        r="9"
        fill="currentColor"
        fillOpacity="0.15"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      {/* Exclamation */}
      <path
        d="M12 7 L12 13"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <circle cx="12" cy="17" r="1" fill="currentColor" />
    </svg>
  );
}
```

**Step 3: Write ShieldCheckDoodle.tsx**

```typescript
import type { ReactNode } from "react";
import type { IconDoodleProps } from "../types.js";

export function ShieldCheckDoodle({
  className = "",
  size = "md",
}: IconDoodleProps): ReactNode {
  const sizeClasses = {
    sm: "w-4 h-4",
    md: "w-5 h-5",
    lg: "w-6 h-6",
  };

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={`${sizeClasses[size]} ${className}`}
      aria-hidden="true"
    >
      {/* Shield */}
      <path
        d="M4 6 Q4 4 6 4 L18 4 Q20 4 20 6 L20 11 Q20 18 12 21 Q4 18 4 11 Z"
        fill="currentColor"
        fillOpacity="0.15"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      {/* Check */}
      <path
        d="M8 12 L11 15 L16 9"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
```

**Step 4: Commit**

```bash
git add packages/web/src/components/doodles/icons/
git commit -m "feat(doodles): add remaining UI doodles (Refresh, Alert, ShieldCheck)"
```

---

## Task 10: Create Achievement Doodles (Characters)

**Files:**
- Create: `packages/web/src/components/doodles/characters/SunriseDoodle.tsx`
- Create: `packages/web/src/components/doodles/characters/FlameDoodle.tsx`
- Create: `packages/web/src/components/doodles/characters/MusicDoodle.tsx`
- Create: `packages/web/src/components/doodles/characters/SparklesDoodle.tsx`
- Create: `packages/web/src/components/doodles/characters/UndoDoodle.tsx`

**Step 1: Write SunriseDoodle.tsx**

```typescript
import type { ReactNode } from "react";
import type { CharacterDoodleProps } from "../types.js";

export function SunriseDoodle({
  className = "",
  animate = true,
}: CharacterDoodleProps): ReactNode {
  return (
    <svg
      viewBox="0 0 100 120"
      fill="none"
      className={`w-6 h-6 ${className}`}
      aria-hidden="true"
    >
      {/* Hills */}
      <path
        d="M10 80 Q30 60 50 75 Q70 60 90 80 L90 90 L10 90 Z"
        fill="currentColor"
        fillOpacity="0.2"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      {/* Sun peeking */}
      <circle
        cx="50"
        cy="65"
        r="15"
        fill="currentColor"
        fillOpacity="0.3"
        stroke="currentColor"
        strokeWidth="2"
        className={animate ? "animate-pulse-scale" : ""}
      />
      {/* Sun rays */}
      <path d="M50 40 L50 35" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <path d="M30 50 L25 45" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <path d="M70 50 L75 45" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      {/* Sun face */}
      <circle cx="45" cy="62" r="1.5" fill="currentColor" />
      <circle cx="55" cy="62" r="1.5" fill="currentColor" />
      <path d="M46 68 Q50 70 54 68" stroke="currentColor" strokeWidth="1" strokeLinecap="round" fill="none" />
    </svg>
  );
}
```

**Step 2: Write FlameDoodle.tsx**

```typescript
import type { ReactNode } from "react";
import type { CharacterDoodleProps } from "../types.js";

export function FlameDoodle({
  className = "",
  animate = true,
}: CharacterDoodleProps): ReactNode {
  return (
    <svg
      viewBox="0 0 100 120"
      fill="none"
      className={`w-6 h-6 ${className}`}
      aria-hidden="true"
    >
      {/* Flame body */}
      <path
        d="M50 95 Q30 95 25 75 Q22 60 35 45 Q40 38 38 28 Q45 35 50 20 Q55 35 62 28 Q60 38 65 45 Q78 60 75 75 Q70 95 50 95"
        fill="currentColor"
        fillOpacity="0.2"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinejoin="round"
        className={animate ? "animate-doodle-wiggle" : ""}
      />
      {/* Inner flame */}
      <path
        d="M50 80 Q40 80 38 68 Q36 58 45 50 Q48 55 50 42 Q52 55 55 50 Q64 58 62 68 Q60 80 50 80"
        fill="currentColor"
        fillOpacity="0.3"
      />
      {/* Face */}
      <circle cx="45" cy="65" r="2" fill="currentColor" />
      <circle cx="55" cy="65" r="2" fill="currentColor" />
      <path d="M46 72 Q50 75 54 72" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" fill="none" />
    </svg>
  );
}
```

**Step 3: Write MusicDoodle.tsx**

```typescript
import type { ReactNode } from "react";
import type { CharacterDoodleProps } from "../types.js";

export function MusicDoodle({
  className = "",
  animate = true,
}: CharacterDoodleProps): ReactNode {
  return (
    <svg
      viewBox="0 0 100 120"
      fill="none"
      className={`w-6 h-6 ${className}`}
      aria-hidden="true"
    >
      {/* Music note */}
      <path
        d="M35 70 L35 30 L65 20 L65 60"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        fill="none"
      />
      <ellipse cx="30" cy="72" rx="8" ry="6" fill="currentColor" fillOpacity="0.3" stroke="currentColor" strokeWidth="2" />
      <ellipse cx="60" cy="62" rx="8" ry="6" fill="currentColor" fillOpacity="0.3" stroke="currentColor" strokeWidth="2" />

      {/* Headphones on note */}
      <path
        d="M25 45 Q25 20 50 15 Q75 20 75 45"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
      />
      <rect x="20" y="42" width="8" height="12" rx="2" fill="currentColor" fillOpacity="0.3" stroke="currentColor" strokeWidth="1.5" />
      <rect x="72" y="42" width="8" height="12" rx="2" fill="currentColor" fillOpacity="0.3" stroke="currentColor" strokeWidth="1.5" />

      {/* Face on note head */}
      <circle cx="35" cy="55" r="1.5" fill="currentColor" className={animate ? "animate-blink-1" : ""} />
      <circle cx="45" cy="55" r="1.5" fill="currentColor" className={animate ? "animate-blink-1" : ""} />
    </svg>
  );
}
```

**Step 4: Write SparklesDoodle.tsx**

```typescript
import type { ReactNode } from "react";
import type { CharacterDoodleProps } from "../types.js";

export function SparklesDoodle({
  className = "",
  animate = true,
}: CharacterDoodleProps): ReactNode {
  return (
    <svg
      viewBox="0 0 100 120"
      fill="none"
      className={`w-6 h-6 ${className}`}
      aria-hidden="true"
    >
      {/* Main star */}
      <path
        d="M50 15 L55 40 L80 45 L55 50 L50 75 L45 50 L20 45 L45 40 Z"
        fill="currentColor"
        fillOpacity="0.2"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
        className={animate ? "animate-twinkle" : ""}
      />
      {/* Small sparkle 1 */}
      <path
        d="M75 20 L77 28 L85 30 L77 32 L75 40 L73 32 L65 30 L73 28 Z"
        fill="currentColor"
        className={animate ? "animate-sparkle-1" : ""}
      />
      {/* Small sparkle 2 */}
      <path
        d="M20 60 L22 66 L28 68 L22 70 L20 76 L18 70 L12 68 L18 66 Z"
        fill="currentColor"
        className={animate ? "animate-sparkle-2" : ""}
      />
      {/* Face on main star */}
      <circle cx="45" cy="48" r="1.5" fill="currentColor" />
      <circle cx="55" cy="48" r="1.5" fill="currentColor" />
      <path d="M46 55 Q50 58 54 55" stroke="currentColor" strokeWidth="1" strokeLinecap="round" fill="none" />
    </svg>
  );
}
```

**Step 5: Write UndoDoodle.tsx**

```typescript
import type { ReactNode } from "react";
import type { CharacterDoodleProps } from "../types.js";

export function UndoDoodle({
  className = "",
  animate = true,
}: CharacterDoodleProps): ReactNode {
  return (
    <svg
      viewBox="0 0 100 120"
      fill="none"
      className={`w-6 h-6 ${className}`}
      aria-hidden="true"
    >
      {/* Curved arrow */}
      <path
        d="M70 80 Q80 60 70 40 Q60 25 40 30"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
        fill="none"
        className={animate ? "animate-doodle-wiggle" : ""}
      />
      {/* Arrow head */}
      <path
        d="M50 20 L35 30 L50 40"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
      {/* Little character at arrow base */}
      <circle cx="70" cy="85" r="8" fill="currentColor" fillOpacity="0.2" stroke="currentColor" strokeWidth="2" />
      <circle cx="68" cy="83" r="1.5" fill="currentColor" />
      <circle cx="72" cy="83" r="1.5" fill="currentColor" />
      <path d="M68 88 Q70 90 72 88" stroke="currentColor" strokeWidth="1" strokeLinecap="round" fill="none" />
    </svg>
  );
}
```

**Step 6: Commit**

```bash
git add packages/web/src/components/doodles/characters/
git commit -m "feat(doodles): add achievement character doodles (Sunrise, Flame, Music, Sparkles, Undo)"
```

---

## Task 11: Update Index Exports

**Files:**
- Modify: `packages/web/src/components/doodles/index.ts`

**Step 1: Read current index.ts**

```bash
cat packages/web/src/components/doodles/index.ts
```

**Step 2: Update index.ts with all new exports**

```typescript
// Existing doodles
export { CalendarDoodle } from "./CalendarDoodle.js";
export { ClockDoodle } from "./ClockDoodle.js";
export { CoffeeBeanDoodle } from "./CoffeeBeanDoodle.js";
export { DancingCupDoodle } from "./DancingCupDoodle.js";
export { EmptyBoxDoodle } from "./EmptyBoxDoodle.js";
export { EqualizerDoodle } from "./EqualizerDoodle.js";
export { GuitarDoodle } from "./GuitarDoodle.js";
export { HeartDoodle } from "./HeartDoodle.js";
export { LightbulbDoodle } from "./LightbulbDoodle.js";
export { LoadingDotsDoodle } from "./LoadingDotsDoodle.js";
export { MusicNoteDoodle } from "./MusicNoteDoodle.js";
export { PartyLightsDoodle } from "./PartyLightsDoodle.js";
export { PeopleDoodle } from "./PeopleDoodle.js";
export { SearchDoodle } from "./SearchDoodle.js";
export { ShieldDoodle } from "./ShieldDoodle.js";
export { SleepyHeadphonesDoodle } from "./SleepyHeadphonesDoodle.js";
export { SpeakerDoodle } from "./SpeakerDoodle.js";
export { StarDoodle } from "./StarDoodle.js";
export { ThumbsUpDoodle } from "./ThumbsUpDoodle.js";
export { TrophyDoodle } from "./TrophyDoodle.js";
export { VinylDoodle } from "./VinylDoodle.js";
export { WarningDoodle } from "./WarningDoodle.js";

// Types
export type { DoodleProps, IconDoodleProps, CharacterDoodleProps } from "./types.js";

// Icon doodles (simplified, 16-20px)
export { PlayDoodle } from "./icons/PlayDoodle.js";
export { PauseDoodle } from "./icons/PauseDoodle.js";
export { SkipDoodle } from "./icons/SkipDoodle.js";
export { StopDoodle } from "./icons/StopDoodle.js";
export { DiscDoodle } from "./icons/DiscDoodle.js";
export { VolumeOffDoodle } from "./icons/VolumeOffDoodle.js";
export { VolumeLowDoodle } from "./icons/VolumeLowDoodle.js";
export { VolumeHighDoodle } from "./icons/VolumeHighDoodle.js";
export { HeadphonesDoodle } from "./icons/HeadphonesDoodle.js";
export { MuteBellDoodle } from "./icons/MuteBellDoodle.js";
export { ChevronUpDoodle } from "./icons/ChevronUpDoodle.js";
export { ChevronDownDoodle } from "./icons/ChevronDownDoodle.js";
export { SortDoodle } from "./icons/SortDoodle.js";
export { PlusDoodle } from "./icons/PlusDoodle.js";
export { LinkDoodle } from "./icons/LinkDoodle.js";
export { CheckDoodle } from "./icons/CheckDoodle.js";
export { PencilDoodle } from "./icons/PencilDoodle.js";
export { TrashDoodle } from "./icons/TrashDoodle.js";
export { BanDoodle } from "./icons/BanDoodle.js";
export { FlagDoodle } from "./icons/FlagDoodle.js";
export { MoreDoodle } from "./icons/MoreDoodle.js";
export { GripDoodle } from "./icons/GripDoodle.js";
export { MenuDoodle } from "./icons/MenuDoodle.js";
export { SlidersDoodle } from "./icons/SlidersDoodle.js";
export { ChevronLeftDoodle } from "./icons/ChevronLeftDoodle.js";
export { ExternalDoodle } from "./icons/ExternalDoodle.js";
export { CloseDoodle } from "./icons/CloseDoodle.js";
export { RefreshDoodle } from "./icons/RefreshDoodle.js";
export { AlertDoodle } from "./icons/AlertDoodle.js";
export { ShieldCheckDoodle } from "./icons/ShieldCheckDoodle.js";

// Character doodles (24px+)
export { DashboardDoodle } from "./characters/DashboardDoodle.js";
export { HistoryDoodle } from "./characters/HistoryDoodle.js";
export { SettingsDoodle } from "./characters/SettingsDoodle.js";
export { FlaskDoodle } from "./characters/FlaskDoodle.js";
export { LogoutDoodle } from "./characters/LogoutDoodle.js";
export { SunriseDoodle } from "./characters/SunriseDoodle.js";
export { FlameDoodle } from "./characters/FlameDoodle.js";
export { MusicDoodle } from "./characters/MusicDoodle.js";
export { SparklesDoodle } from "./characters/SparklesDoodle.js";
export { UndoDoodle } from "./characters/UndoDoodle.js";
```

**Step 3: Commit**

```bash
git add packages/web/src/components/doodles/index.ts
git commit -m "feat(doodles): update index exports with all new doodle components"
```

---

## Task 12: Add New Animation Classes

**Files:**
- Modify: `packages/web/src/styles/app.css`

**Step 1: Add new animation keyframes at end of file**

Add before the `/* Reduced motion support */` comment:

```css
/* Doodle icon animations */

@keyframes doodle-wiggle {
  0%, 100% {
    transform: rotate(-3deg);
  }
  50% {
    transform: rotate(3deg);
  }
}

.animate-doodle-wiggle {
  animation: doodle-wiggle 2s ease-in-out infinite;
}

@keyframes doodle-bounce {
  0%, 100% {
    transform: translateY(0) scale(1);
  }
  50% {
    transform: translateY(-3px) scale(1.05);
  }
}

.animate-doodle-bounce {
  animation: doodle-bounce 0.6s ease-in-out;
}

@keyframes doodle-pulse {
  0%, 100% {
    opacity: 1;
    transform: scale(1);
  }
  50% {
    opacity: 0.8;
    transform: scale(0.95);
  }
}

.animate-doodle-pulse {
  animation: doodle-pulse 1.5s ease-in-out infinite;
}
```

**Step 2: Update reduced motion section to include new animations**

Add to the `@media (prefers-reduced-motion: reduce)` block:
```css
  .animate-doodle-wiggle,
  .animate-doodle-bounce,
  .animate-doodle-pulse,
```

**Step 3: Commit**

```bash
git add packages/web/src/styles/app.css
git commit -m "feat(doodles): add animation classes for icon doodles"
```

---

## Task 13: Replace Icons in Sidebar.tsx

**Files:**
- Modify: `packages/web/src/components/Sidebar.tsx`

**Step 1: Update imports**

Replace lucide imports:
```typescript
// Remove these:
import { LayoutDashboard, Trophy, History, Lightbulb, Settings, FlaskConical, LogOut, X } from "lucide-react";

// Add these:
import {
  DashboardDoodle,
  TrophyDoodle,
  HistoryDoodle,
  LightbulbDoodle,
  SettingsDoodle,
  FlaskDoodle,
  LogoutDoodle,
  CloseDoodle,
} from "./doodles/index.js";
```

**Step 2: Replace icon usage**

Find each icon usage and replace:
- `<LayoutDashboard className="..." />` → `<DashboardDoodle className="..." />`
- `<Trophy className="..." />` → `<TrophyDoodle className="..." />`
- `<History className="..." />` → `<HistoryDoodle className="..." />`
- `<Lightbulb className="..." />` → `<LightbulbDoodle className="..." />`
- `<Settings className="..." />` → `<SettingsDoodle className="..." />`
- `<FlaskConical className="..." />` → `<FlaskDoodle className="..." />`
- `<LogOut className="..." />` → `<LogoutDoodle className="..." />`
- `<X className="..." />` → `<CloseDoodle size="md" className="..." />`

**Step 3: Commit**

```bash
git add packages/web/src/components/Sidebar.tsx
git commit -m "refactor(ui): replace lucide icons with doodles in Sidebar"
```

---

## Task 14: Replace Icons in NowPlayingBar.tsx

**Files:**
- Modify: `packages/web/src/components/NowPlayingBar.tsx`

**Step 1: Update imports**

Replace lucide imports with doodle equivalents for:
- `Play`, `Pause`, `SkipForward`, `Square` → `PlayDoodle`, `PauseDoodle`, `SkipDoodle`, `StopDoodle`
- `VolumeX`, `Headphones` → `VolumeOffDoodle`, `HeadphonesDoodle`
- `BellOff` → `MuteBellDoodle`
- `ChevronDown`, `ChevronUp` → `ChevronDownDoodle`, `ChevronUpDoodle`
- `SlidersHorizontal` → `SlidersDoodle`
- `EarOff` - keep as is (no doodle equivalent needed)

**Step 2: Replace icon usage throughout component**

**Step 3: Commit**

```bash
git add packages/web/src/components/NowPlayingBar.tsx
git commit -m "refactor(ui): replace lucide icons with doodles in NowPlayingBar"
```

---

## Task 15: Replace Icons in PlaylistQueueRow.tsx

**Files:**
- Modify: `packages/web/src/components/PlaylistQueueRow.tsx`

**Step 1: Update imports**

Replace:
- `ChevronUp`, `ChevronDown` → `ChevronUpDoodle`, `ChevronDownDoodle`
- `Disc3` → `DiscDoodle`
- `GripVertical` → `GripDoodle`

**Step 2: Replace icon usage**

**Step 3: Commit**

```bash
git add packages/web/src/components/PlaylistQueueRow.tsx
git commit -m "refactor(ui): replace lucide icons with doodles in PlaylistQueueRow"
```

---

## Task 16: Replace Icons in Remaining Components (Batch)

**Files to modify:**
- `packages/web/src/components/AddSongSection.tsx`
- `packages/web/src/components/AudioPlayer.tsx`
- `packages/web/src/components/VolumeControl.tsx`
- `packages/web/src/components/AdminBroadcastControls.tsx`
- `packages/web/src/components/PlaylistQueueSection.tsx`
- `packages/web/src/components/SongActionMenu.tsx`
- `packages/web/src/components/FlagButton.tsx`
- `packages/web/src/components/BlockButton.tsx`
- `packages/web/src/components/LuckySkipButton.tsx`
- `packages/web/src/components/ScheduleMuteButton.tsx`
- `packages/web/src/components/DemoBanner.tsx`
- `packages/web/src/components/RouteErrorFallback.tsx`
- `packages/web/src/components/MutationErrorBanner.tsx`

**Step 1-3 for each file:** Update imports, replace icons, commit

```bash
git add packages/web/src/components/
git commit -m "refactor(ui): replace lucide icons with doodles in remaining components"
```

---

## Task 17: Replace Icons in Admin Components (Batch)

**Files to modify:**
- `packages/web/src/components/admin/BlockSongModal.tsx`
- `packages/web/src/components/admin/FlaggedToolbar.tsx`
- `packages/web/src/components/admin/FlaggedSongRow.tsx`

**Step 1-3:** Update imports, replace icons, commit

```bash
git add packages/web/src/components/admin/
git commit -m "refactor(ui): replace lucide icons with doodles in admin components"
```

---

## Task 18: Replace Icons in Routes (Batch)

**Files to modify:**
- `packages/web/src/routes/login.tsx`
- `packages/web/src/routes/_app.tsx`
- `packages/web/src/routes/_app/history.tsx`
- `packages/web/src/routes/_app/leaderboard.tsx`
- `packages/web/src/routes/_app/admin/users.tsx`
- `packages/web/src/routes/_app/admin/blacklist.tsx`
- `packages/web/src/routes/_app/devtool.tsx`
- `packages/web/src/routes/_app/feature-requests.tsx`

**Step 1-3:** Update imports, replace icons, commit

```bash
git add packages/web/src/routes/
git commit -m "refactor(ui): replace lucide icons with doodles in routes"
```

---

## Task 19: Remove lucide-react Dependency

**Files:**
- Modify: `packages/web/package.json`

**Step 1: Check if lucide-react is still needed**

Search for any remaining lucide imports:
```bash
grep -r "from 'lucide-react'" packages/web/src/ || echo "No lucide imports found"
```

**Step 2: If no imports remain, remove from package.json**

Remove `"lucide-react": "^x.x.x"` from dependencies.

**Step 3: Run pnpm install**

```bash
pnpm install
```

**Step 4: Commit**

```bash
git add packages/web/package.json pnpm-lock.yaml
git commit -m "chore(deps): remove lucide-react dependency"
```

---

## Task 20: Type Check and Lint

**Step 1: Run type check**

```bash
pnpm -r typecheck
```

Expected: No errors

**Step 2: Run linter**

```bash
pnpm lint
```

Expected: No errors (or auto-fixable)

**Step 3: Auto-fix if needed**

```bash
pnpm lint:fix
```

**Step 4: Commit any fixes**

```bash
git add -A
git commit -m "style: fix lint issues" || echo "No changes to commit"
```

---

## Task 21: Final Verification

**Step 1: Verify all doodles export correctly**

```bash
cd packages/web
npx tsc --noEmit --project tsconfig.json 2>&1 | head -50
```

**Step 2: Build the web app**

```bash
pnpm --filter @music-player/web build
```

Expected: Build succeeds

**Step 3: Run tests**

```bash
pnpm test:web
```

Expected: All tests pass

---

## Summary

This plan creates ~35 new doodle components and replaces all lucide-react icons throughout the app. The work is organized in bite-sized tasks that can be executed sequentially.

**Key conventions followed:**
- All doodles use `currentColor` for theming
- Icon doodles (16-20px) in `icons/` directory
- Character doodles (24px+) in `characters/` directory
- Shared types in `types.ts`
- All exports through `index.ts`
- CSS animations in `app.css` with reduced motion support
