import type { ChangeEvent, FocusEvent, ReactNode } from "react";
import { useCallback, useEffect, useRef, useState } from "react";

const ITEM_HEIGHT = 32; // h-8 = 2rem = 32px
const VISIBLE_COUNT = 5;
const PAD = Math.floor(VISIBLE_COUNT / 2); // 2 — used for JS scroll math

const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0"));
const MINUTES = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, "0"));

const inputClass =
  "w-12 rounded border border-border bg-surface-elevated px-1 py-1 text-center font-mono text-sm text-text-primary focus:outline-none focus:ring-1 focus:ring-green-accent [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none";

interface TimeInputProps {
  value: string; // padded "HH" or "MM"
  min: number;
  max: number;
  onChange: (padded: string) => void;
  label: string;
}

function TimeInput({ value, min, max, onChange, label }: TimeInputProps): ReactNode {
  const [local, setLocal] = useState(() => String(Number(value)));
  const isFocused = useRef(false);

  // Sync when drum scrolls (only when not actively typing)
  useEffect(() => {
    if (!isFocused.current) {
      setLocal(String(Number(value)));
    }
  }, [value]);

  function handleChange(e: ChangeEvent<HTMLInputElement>): void {
    const raw = e.target.value;
    setLocal(raw);
    if (raw === "") return;
    const n = Number(raw);
    if (!Number.isNaN(n) && n >= min && n <= max) {
      onChange(String(n).padStart(2, "0"));
    }
  }

  function handleFocus(e: FocusEvent<HTMLInputElement>): void {
    isFocused.current = true;
    e.target.select();
  }

  function handleBlur(): void {
    isFocused.current = false;
    const n = Math.max(min, Math.min(max, Number(local) || min));
    const padded = String(n).padStart(2, "0");
    setLocal(String(n));
    onChange(padded);
  }

  return (
    <input
      type="number"
      min={min}
      max={max}
      value={local}
      onChange={handleChange}
      onFocus={handleFocus}
      onBlur={handleBlur}
      aria-label={label}
      className={inputClass}
    />
  );
}

interface ScrollColumnProps {
  items: string[];
  value: string;
  onChange: (v: string) => void;
  label: string;
}

function ScrollColumn({ items, value, onChange, label }: ScrollColumnProps): ReactNode {
  const ref = useRef<HTMLDivElement>(null);

  const scrollToIndex = useCallback((idx: number, behavior: ScrollBehavior = "auto"): void => {
    ref.current?.scrollTo({ top: idx * ITEM_HEIGHT, behavior });
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: intentionally run once on mount only
  useEffect(() => {
    const idx = items.indexOf(value);
    if (idx >= 0) scrollToIndex(idx);
  }, []);

  useEffect(() => {
    const idx = items.indexOf(value);
    if (idx < 0) return;
    const el = ref.current;
    if (!el) return;
    const currentIdx = Math.round(el.scrollTop / ITEM_HEIGHT);
    if (currentIdx !== idx) scrollToIndex(idx, "smooth");
  }, [value, items, scrollToIndex]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    function commit(): void {
      if (!el) return;
      const idx = Math.round(el.scrollTop / ITEM_HEIGHT);
      const clamped = Math.max(0, Math.min(items.length - 1, idx));
      onChange(items[clamped]);
    }

    if ("onscrollend" in window) {
      el.addEventListener("scrollend", commit);
      return () => el.removeEventListener("scrollend", commit);
    }

    let timer: ReturnType<typeof setTimeout>;
    function onScroll(): void {
      clearTimeout(timer);
      timer = setTimeout(commit, 120);
    }
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      el.removeEventListener("scroll", onScroll);
      clearTimeout(timer);
    };
  }, [items, onChange]);

  // w-12=48px  h-40=160px(5×32)  top-16=64px(2×32)  h-8=32px  h-16=64px
  return (
    <div className="relative h-40 w-12">
      <div className="pointer-events-none absolute inset-x-1 top-16 z-10 h-8 rounded border border-green-accent/25 bg-green-accent/5" />
      <div className="pointer-events-none absolute inset-x-0 top-0 z-20 h-16 bg-gradient-to-b from-surface to-transparent" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-16 bg-gradient-to-t from-surface to-transparent" />
      <div
        ref={ref}
        className="no-scrollbar absolute inset-0 overflow-y-scroll snap-y snap-mandatory"
        role="listbox"
        aria-label={label}
      >
        {Array.from({ length: PAD }, (_, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: static fixed-length padding array, never reorders
          <div key={`top-pad-${label}-${i}`} className="h-8" aria-hidden="true" />
        ))}
        {items.map((item, i) => (
          <div
            key={item}
            role="option"
            aria-selected={item === value}
            tabIndex={0}
            className={`h-8 snap-center flex cursor-pointer select-none items-center justify-center font-mono text-xs transition-colors duration-100 ${
              item === value ? "font-semibold text-text-primary" : "text-text-muted/50"
            }`}
            onClick={() => {
              scrollToIndex(i, "smooth");
              onChange(item);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                scrollToIndex(i, "smooth");
                onChange(item);
              }
            }}
          >
            {item}
          </div>
        ))}
        {Array.from({ length: PAD }, (_, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: static fixed-length padding array, never reorders
          <div key={`bot-pad-${label}-${i}`} className="h-8" aria-hidden="true" />
        ))}
      </div>
    </div>
  );
}

interface TimePickerProps {
  value: string; // "HH:MM" 24h
  onChange: (value: string) => void;
  disabled?: boolean;
  label?: string;
}

export function TimePicker({
  value,
  onChange,
  disabled = false,
  label,
}: TimePickerProps): ReactNode {
  const [hh, mm] = value ? value.split(":") : ["00", "00"];

  return (
    // biome-ignore lint/a11y/useSemanticElements: fieldset breaks flexbox styling; group role is appropriate here
    <div
      role="group"
      className={`flex flex-col items-center gap-2 ${disabled ? "pointer-events-none opacity-50" : ""}`}
      aria-label={label}
    >
      {/* Synced number inputs — local state allows free typing, blurs commit */}
      <div className="flex items-center gap-1">
        <TimeInput
          value={hh}
          min={0}
          max={23}
          onChange={(h) => onChange(`${h}:${mm}`)}
          label="Hour"
        />
        <span className="font-mono text-sm font-bold text-text-muted">:</span>
        <TimeInput
          value={mm}
          min={0}
          max={59}
          onChange={(m) => onChange(`${hh}:${m}`)}
          label="Minute"
        />
      </div>

      {/* Scroll drums */}
      <div className="inline-flex items-center overflow-hidden rounded-lg border border-border bg-surface">
        <ScrollColumn
          items={HOURS}
          value={hh}
          onChange={(h) => onChange(`${h}:${mm}`)}
          label="Hour"
        />
        <span className="z-30 select-none px-0.5 font-mono text-xs font-bold text-text-muted">
          :
        </span>
        <ScrollColumn
          items={MINUTES}
          value={mm}
          onChange={(m) => onChange(`${hh}:${m}`)}
          label="Minute"
        />
      </div>
    </div>
  );
}
