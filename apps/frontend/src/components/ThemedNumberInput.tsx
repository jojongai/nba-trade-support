"use client";

import { Minus, Plus } from "lucide-react";
import { cx } from "@/components/ui";

type ThemedNumberInputProps = {
  value: number | "";
  onChange: (value: number | "") => void;
  step?: number;
  min?: number;
  max?: number;
  className?: string;
  /** Allow empty string (no default to 0 on change) */
  allowEmpty?: boolean;
  id?: string;
  ariaLabel?: string;
};

export function ThemedNumberInput({
  value,
  onChange,
  step = 1,
  min = undefined,
  max = undefined,
  className = "",
  allowEmpty = false,
  id,
  ariaLabel,
}: ThemedNumberInputProps) {
  const num = typeof value === "number" ? value : (min ?? 0);
  const isEmpty = value === "";

  const handleStep = (delta: number) => {
    if (isEmpty) {
      onChange(min ?? 0);
      return;
    }
    let next = num + delta;
    if (min != null && next < min) next = min;
    if (max != null && next > max) next = max;
    const rounded = step >= 1 ? Math.round(next) : Number(next.toFixed(2));
    onChange(rounded);
  };

  const stepBtn =
    "flex w-7 shrink-0 items-center justify-center text-ink-faint transition-colors hover:bg-white/[0.05] hover:text-ink disabled:opacity-30 disabled:hover:bg-transparent";

  return (
    <div
      className={cx(
        "flex h-8 items-stretch overflow-hidden rounded border border-line bg-canvas transition-colors hover:border-line-strong focus-within:border-accent/70",
        className
      )}
    >
      <button
        type="button"
        tabIndex={-1}
        onClick={() => handleStep(-step)}
        disabled={!isEmpty && min != null && num <= min}
        className={cx(stepBtn, "border-r border-line")}
        aria-label="Decrease"
      >
        <Minus className="h-3 w-3" />
      </button>
      <input
        id={id}
        aria-label={ariaLabel}
        type="number"
        inputMode="decimal"
        step={step}
        min={min}
        max={max}
        value={isEmpty ? "" : value}
        onChange={(e) => {
          const raw = e.target.value;
          if (raw === "" && allowEmpty) {
            onChange("");
            return;
          }
          const n = step >= 1 ? parseInt(raw, 10) : parseFloat(raw);
          if (!Number.isNaN(n)) onChange(n);
        }}
        className="themed-number-input num w-full min-w-0 bg-transparent px-1 text-center text-[13px] text-ink focus:outline-none"
      />
      <button
        type="button"
        tabIndex={-1}
        onClick={() => handleStep(step)}
        disabled={!isEmpty && max != null && num >= max}
        className={cx(stepBtn, "border-l border-line")}
        aria-label="Increase"
      >
        <Plus className="h-3 w-3" />
      </button>
    </div>
  );
}
