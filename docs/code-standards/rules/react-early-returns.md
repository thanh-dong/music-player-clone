---
title: Guard Clauses with Early Return
category: react
impact: medium
tags: rendering, components, patterns
---

## Guard Clauses with Early Return

Use guard clauses with early return null for conditional rendering. Avoids deep nesting.

```typescript
// incorrect
export function NowPlaying({ track }: Props) {
  return (
    <div>
      {track && (
        <div className="flex items-center gap-3">
          <img src={track.coverUrl} />
          <span>{track.title}</span>
        </div>
      )}
    </div>
  );
}

// correct
export function NowPlaying({ track }: Props) {
  if (!track) return null;
  return (
    <div className="flex items-center gap-3">
      <img src={track.coverUrl} />
      <span>{track.title}</span>
    </div>
  );
}
```
