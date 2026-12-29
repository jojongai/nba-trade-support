"use client";

import { useState, useRef, useEffect } from "react";
import { Check, ChevronDown } from "lucide-react";
import { cx } from "@/components/ui";

export type ThemedSelectOption = { value: string; label: string };

type ThemedSelectProps = {
  value: string;
  onChange: (value: string) => void;
  options: ThemedSelectOption[];
  placeholder?: string;
  className?: string;
  /** Optional: align dropdown menu (e.g. "right" for RTL or narrow containers) */
  align?: "left" | "right";
  ariaLabel?: string;
};

export function ThemedSelect({
  value,
  onChange,
  options,
  placeholder = "Select…",
  className = "",
  align = "left",
  ariaLabel,
}: ThemedSelectProps) {
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const selectedIndex = options.findIndex((o) => o.value === value);
  const selectedOption = selectedIndex >= 0 ? options[selectedIndex] : undefined;

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    if (open) setHighlight(Math.max(0, selectedIndex));
  }, [open, selectedIndex]);

  useEffect(() => {
    if (!open) return;
    listRef.current?.children[highlight]?.scrollIntoView({ block: "nearest" });
  }, [highlight, open]);

  const choose = (i: number) => {
    const opt = options[i];
    if (!opt) return;
    onChange(opt.value);
    setOpen(false);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      setOpen(false);
      return;
    }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        return;
      }
      const d = e.key === "ArrowDown" ? 1 : -1;
      setHighlight((h) => (h + d + options.length) % options.length);
    }
    if ((e.key === "Enter" || e.key === " ") && open) {
      e.preventDefault();
      choose(highlight);
    }
  };

  return (
    <div ref={ref} className={cx("relative", className)} onKeyDown={onKeyDown}>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={() => setOpen((o) => !o)}
        className={cx(
          "relative flex h-9 w-full items-center rounded border bg-canvas pl-3 pr-8 text-left text-[13px] transition-colors focus:outline-none",
          open ? "border-accent/70" : "border-line hover:border-line-strong"
        )}
      >
        <span className={cx("truncate", selectedOption ? "text-ink" : "text-ink-ghost")}>
          {selectedOption ? selectedOption.label : placeholder}
        </span>
        <ChevronDown
          className={cx(
            "absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-faint transition-transform",
            open && "rotate-180"
          )}
          aria-hidden
        />
      </button>

      {open && (
        <ul
          ref={listRef}
          role="listbox"
          className={cx(
            "absolute z-50 mt-1 max-h-64 min-w-full animate-fade-in overflow-auto rounded border border-line-strong bg-raised p-1 shadow-[0_12px_32px_-8px_rgba(0,0,0,0.6)]",
            align === "right" ? "right-0" : "left-0"
          )}
        >
          {options.map((opt, i) => {
            const selected = opt.value === value;
            return (
              <li key={opt.value} role="option" aria-selected={selected}>
                <button
                  type="button"
                  tabIndex={-1}
                  onMouseEnter={() => setHighlight(i)}
                  onClick={() => choose(i)}
                  className={cx(
                    "flex w-full items-center justify-between gap-3 whitespace-nowrap rounded-[4px] px-2 py-1.5 text-left text-[13px]",
                    i === highlight ? "bg-white/[0.06] text-ink" : "text-ink-muted"
                  )}
                >
                  {opt.label}
                  {selected && <Check className="h-3.5 w-3.5 text-accent-text" aria-hidden />}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
