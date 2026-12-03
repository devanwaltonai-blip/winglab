import React, { useState } from "react";

/**
 * A number box that lets you finish typing before it holds you to its limits.
 * A value inside the range applies at once (so the stepper arrows feel live);
 * anything else waits until you leave the box, and is then brought into range.
 */
export function NumberField({
  value,
  min,
  max,
  step,
  onCommit,
  label,
  disabled,
  className,
}: {
  value: number;
  min: number;
  max: number;
  step?: number;
  onCommit: (value: number) => void;
  label: string;
  disabled?: boolean;
  className?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const clamp = (n: number) => Math.max(min, Math.min(max, Math.round(n)));
  const settle = (text: string) => {
    const n = Number(text);
    if (text.trim() !== "" && Number.isFinite(n) && clamp(n) !== value)
      onCommit(clamp(n));
    setDraft(null);
  };
  return (
    <input
      type="number"
      inputMode="numeric"
      className={className}
      aria-label={label}
      min={min}
      max={max}
      step={step}
      disabled={disabled}
      value={draft ?? value}
      onChange={(e) => {
        const text = e.target.value,
          n = Number(text);
        if (text.trim() !== "" && Number.isInteger(n) && n >= min && n <= max) {
          setDraft(null);
          if (n !== value) onCommit(n);
        } else setDraft(text);
      }}
      onBlur={() => {
        if (draft !== null) settle(draft);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") setDraft(null);
      }}
    />
  );
}

/** A text box that saves once, when you leave it, instead of on every key. */
export function TextField({
  value,
  onCommit,
  label,
  maxLength,
  disabled,
  className,
}: {
  value: string;
  onCommit: (value: string) => void;
  label: string;
  maxLength?: number;
  disabled?: boolean;
  className?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      className={className}
      aria-label={label}
      maxLength={maxLength}
      disabled={disabled}
      value={draft ?? value}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        if (draft !== null && draft !== value) onCommit(draft);
        setDraft(null);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") setDraft(null);
      }}
    />
  );
}
