---
title: Named Props Interface with Destructuring
category: react
impact: high
tags: components, props, typescript
---

## Named Props Interface with Destructuring

Define props as ${ComponentName}Props interface. Destructure in the function signature with defaults.

```typescript
// incorrect
export function Button(props: { label: string; onClick: () => void }) {
  return <button onClick={props.onClick}>{props.label}</button>;
}

// correct
interface PlayButtonProps {
  children: ReactNode;
  variant?: "default" | "primary" | "danger";
  onClick?: () => void;
  disabled?: boolean;
}

export function PlayButton({
  children,
  variant = "default",
  onClick,
  disabled = false,
}: PlayButtonProps) { /* ... */ }
```
