"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import type { FantasyPlayer } from "@/types/players";
import { cx, Kbd } from "@/components/ui";

type PlayerSearchProps = {
  /** Candidate players (already filtered for eligibility / duplicates). */
  players: FantasyPlayer[];
  onSelect: (p: FantasyPlayer) => void;
  query: string;
  onQueryChange: (q: string) => void;
  placeholder?: string;
  autoFocus?: boolean;
  onCancel?: () => void;
  limit?: number;
  size?: "sm" | "md";
  disabled?: boolean;
};

/**
 * Inline combobox: type to filter, ↑/↓ to move, Enter to pick, Esc to close.
 * Results render in a floating list anchored under the input.
 */
export function PlayerSearch({
  players,
  onSelect,
  query,
  onQueryChange,
  placeholder = "Search players",
  autoFocus,
  onCancel,
  limit = 8,
  size = "md",
  disabled,
}: PlayerSearchProps) {
  const [active, setActive] = useState(0);
  const [focused, setFocused] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const listId = useId();

  const results = useMemo(() => (query.trim() ? players.slice(0, limit) : []), [players, query, limit]);
  const open = focused && query.trim().length > 0;

  useEffect(() => setActive(0), [query]);

  const pick = (p: FantasyPlayer | undefined) => {
    if (!p) return;
    onSelect(p);
    onQueryChange("");
    setActive(0);
  };

  return (
    <div
      ref={wrapRef}
      className="relative"
      onBlur={(e) => {
        if (!wrapRef.current?.contains(e.relatedTarget as Node)) setFocused(false);
      }}
    >
      <Search
        className={cx(
          "pointer-events-none absolute top-1/2 -translate-y-1/2 text-ink-ghost",
          size === "sm" ? "left-2.5 h-3.5 w-3.5" : "left-3 h-4 w-4"
        )}
        aria-hidden
      />
      <input
        ref={inputRef}
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        disabled={disabled}
        autoFocus={autoFocus}
        placeholder={placeholder}
        value={query}
        onFocus={() => setFocused(true)}
        onChange={(e) => onQueryChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((a) => Math.min(results.length - 1, a + 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => Math.max(0, a - 1));
          } else if (e.key === "Enter") {
            e.preventDefault();
            pick(results[active]);
          } else if (e.key === "Escape") {
            if (query) onQueryChange("");
            else onCancel?.();
          }
        }}
        className={cx(
          "input pr-8",
          size === "sm" ? "h-8 pl-8 text-xs" : "pl-9"
        )}
      />
      {onCancel && (
        <button
          type="button"
          onClick={onCancel}
          className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-1 text-ink-ghost hover:bg-white/[0.06] hover:text-ink"
          aria-label="Cancel search"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}

      {open && (
        <div className="absolute left-0 right-0 z-40 mt-1 animate-fade-in overflow-hidden rounded border border-line-strong bg-raised shadow-[0_16px_40px_-12px_rgba(0,0,0,0.7)]">
          {results.length === 0 ? (
            <div className="px-3 py-4 text-center text-xs text-ink-faint">No players match “{query.trim()}”</div>
          ) : (
            <ul id={listId} role="listbox" className="max-h-72 overflow-y-auto p-1">
              {results.map((p, i) => (
                <li key={p.id} role="option" aria-selected={i === active}>
                  <button
                    type="button"
                    onMouseEnter={() => setActive(i)}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => pick(p)}
                    className={cx(
                      "flex w-full items-center gap-3 rounded-[4px] px-2 py-1.5 text-left",
                      i === active ? "bg-white/[0.06]" : ""
                    )}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] text-ink">{p.name}</span>
                      <span className="block text-2xs text-ink-faint">
                        {[p.team, p.position].filter(Boolean).join(" · ") || "—"}
                        {p.fantasRank != null && <span className="num ml-1.5 text-ink-ghost">#{p.fantasRank}</span>}
                      </span>
                    </span>
                    <span className="num hidden shrink-0 text-2xs text-ink-faint sm:block">
                      {p.ppg ?? "—"} / {p.rpg ?? "—"} / {p.apg ?? "—"}
                    </span>
                    {p.tradeValue != null && (
                      <span className="num w-10 shrink-0 text-right text-xs text-ink-muted">{p.tradeValue.toFixed(2)}</span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="flex items-center gap-3 border-t border-line px-3 py-1.5 text-2xs text-ink-ghost">
            <span className="flex items-center gap-1"><Kbd>↑</Kbd><Kbd>↓</Kbd> move</span>
            <span className="flex items-center gap-1"><Kbd>↵</Kbd> add</span>
            <span className="flex items-center gap-1"><Kbd>esc</Kbd> clear</span>
          </div>
        </div>
      )}
    </div>
  );
}
