"use client";

import type { FantasyPlayer } from "@/types/players";
import { X } from "lucide-react";
import { cx } from "@/components/ui";

interface PlayerCardProps {
  player: FantasyPlayer;
  onRemove?: () => void;
  showTradeValue?: boolean;
  draggable?: boolean;
  onClick?: () => void;
}

/** Compact one-line player row used on both sides of the trade builder. */
export function PlayerCard({ player, onRemove, showTradeValue = false, draggable = false, onClick }: PlayerCardProps) {
  const vol = player.volatility ?? 0;
  const meta = [player.team, player.position].filter(Boolean).join(" · ");
  const hasStats = player.ppg != null || player.rpg != null || player.apg != null;

  return (
    <div
      className={cx(
        "group flex items-center gap-3 px-3 py-2.5 transition-colors hover:bg-white/[0.02]",
        onClick && "cursor-pointer",
        draggable && "cursor-move"
      )}
      onClick={onClick}
      draggable={draggable}
    >
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <span className="truncate text-[13px] font-medium text-ink">{player.name}</span>
          {player.injuryStatus && player.injuryStatus !== "healthy" && (
            <span className="text-2xs font-semibold uppercase text-loss-text">
              {player.injuryStatus === "out" ? "Out" : "GTD"}
            </span>
          )}
          {vol > 30 && <span className="text-2xs font-medium uppercase text-even-text">Volatile</span>}
        </div>
        <div className="mt-0.5 flex items-center gap-2 text-xs text-ink-faint">
          {meta && <span>{meta}</span>}
          {player.fantasRank != null && <span className="num text-ink-ghost">#{player.fantasRank}</span>}
          {hasStats && (
            <span className="num hidden text-ink-ghost sm:inline">
              {player.ppg ?? "—"}p · {player.rpg ?? "—"}r · {player.apg ?? "—"}a
            </span>
          )}
        </div>
      </div>

      {showTradeValue && (
        <span className="num shrink-0 text-[13px] text-ink-muted">
          {player.tradeValue != null ? player.tradeValue.toFixed(2) : "—"}
        </span>
      )}

      {onRemove && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
          className="-mr-1 shrink-0 rounded p-1 text-ink-ghost opacity-60 transition hover:bg-white/[0.06] hover:text-ink group-hover:opacity-100"
          aria-label={`Remove ${player.name}`}
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}
