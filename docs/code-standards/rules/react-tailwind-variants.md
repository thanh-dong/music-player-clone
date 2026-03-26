---
title: Tailwind Variant Record Objects
category: react
impact: medium
tags: styling, tailwind, variants
---

## Tailwind Variant Record Objects

Define variant styles as a Record object. Concatenate with base styles via template literals.

```tsx
// incorrect - inline conditional classes
<button className={`px-4 py-2 ${variant === "primary" ? "bg-indigo-600 text-white" : "bg-gray-100 text-gray-900"}`}>

// correct - variant object
const variants = {
  default: "bg-gray-100 text-gray-900 hover:bg-gray-200",
  primary: "bg-indigo-600 text-white hover:bg-indigo-700",
  danger: "bg-red-600 text-white hover:bg-red-700",
};
<button className={`${baseStyles} ${variants[variant]}`}>
```
