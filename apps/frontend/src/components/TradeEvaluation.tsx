"use client";

import type { FantasyPlayer } from "@/types/players";
import type { RankingRow } from "@/lib/api";
import { getLeagueSettings } from "@/lib/league-settings";
import { buildTradeContextForLLM, type RosterSlotInput } from "@/lib/trade-context";
import type { LLMTradeResponse } from "@/lib/llm-response";
import { TradeAnalysisLLM } from "@/components/TradeAnalysisLLM";
import { Delta, Modal, cx } from "@/components/ui";
import { X } from "lucide-react";
import { useState, type ReactNode } from "react";

interface TradeEvaluationProps {
  tradingAway: FantasyPlayer[];
  receiving: FantasyPlayer[];
  rankings?: RankingRow[];
  rosterSlots?: RosterSlotInput[];
  llmResponse?: LLMTradeResponse | null;
  llmLoading?: boolean;
  llmError?: string | null;
  onRetry?: () => void;
}

type CountingKey = "PTS" | "REB" | "AST" | "STL" | "BLK" | "FG3M" | "TOV";

function getRankingRow(rankings: RankingRow[], playerId: string): RankingRow | undefined {
  const pid = parseInt(playerId, 10);
  return rankings.find((r) => r.player_id === pid);
}

function sumStatFromRankings(players: FantasyPlayer[], rankings: RankingRow[], statKey: CountingKey): number {
  return players.reduce((acc, p) => {
    const r = getRankingRow(rankings, p.id);
    const gp = r?.GP ?? 1;
    const val = r?.[statKey] ?? 0;
    return acc + (gp > 0 ? val / gp : 0);
  }, 0);
}

/** Combined shooting % for a group: per-game makes / per-game attempts (volume-weighted). */
function avgPctFromRankings(players: FantasyPlayer[], rankings: RankingRow[], statKey: "FG_PCT" | "FT_PCT"): number {
  const [madeKey, attKey] = statKey === "FG_PCT" ? (["FGM", "FGA"] as const) : (["FTM", "FTA"] as const);
  let made = 0;
  let att = 0;
  for (const p of players) {
    const r = getRankingRow(rankings, p.id);
    const gp = r?.GP ?? 0;
    if (!r || gp <= 0) continue;
    made += (r[madeKey] ?? 0) / gp;
    att += (r[attKey] ?? 0) / gp;
  }
  return att > 0 ? made / att : 0;
}

type CategoryRow = {
  key: string;
  label: string;
  plain: string;
  give: number;
  get: number;
  pct?: boolean;
  invert?: boolean;
};

export function TradeEvaluation({
  tradingAway,
  receiving,
  rankings = [],
  rosterSlots = [],
  llmResponse = null,
  llmLoading = false,
  llmError = null,
  onRetry,
}: TradeEvaluationProps) {
  const [statsPlayerId, setStatsPlayerId] = useState<string | null>(null);

  const leagueSettings = getLeagueSettings();
  const tradeContext = buildTradeContextForLLM(tradingAway, receiving, rankings, {
    useSavedWeights: true,
    rosterSlots,
    leagueSettings,
  });
  const otherTargets = tradeContext.other_players_to_target;
  const statsRow = statsPlayerId ? getRankingRow(rankings, statsPlayerId) : undefined;

  if (tradingAway.length === 0 || receiving.length === 0) {
    return null;
  }

  const cat = (key: CountingKey) => ({
    give: sumStatFromRankings(tradingAway, rankings, key),
    get: sumStatFromRankings(receiving, rankings, key),
  });

  const rows: CategoryRow[] = [
    { key: "pts", label: "PTS", plain: "Points per game", ...cat("PTS") },
    { key: "reb", label: "REB", plain: "Rebounds per game", ...cat("REB") },
    { key: "ast", label: "AST", plain: "Assists per game", ...cat("AST") },
    { key: "3pm", label: "3PM", plain: "Threes made per game", ...cat("FG3M") },
    { key: "stl", label: "STL", plain: "Steals per game", ...cat("STL") },
    { key: "blk", label: "BLK", plain: "Blocks per game", ...cat("BLK") },
    { key: "tov", label: "TOV", plain: "Turnovers per game (lower is better)", invert: true, ...cat("TOV") },
    {
      key: "fg",
      label: "FG%",
      plain: "Combined field goal % (makes ÷ attempts per game)",
      pct: true,
      give: avgPctFromRankings(tradingAway, rankings, "FG_PCT"),
      get: avgPctFromRankings(receiving, rankings, "FG_PCT"),
    },
    {
      key: "ft",
      label: "FT%",
      plain: "Combined free throw % (makes ÷ attempts per game)",
      pct: true,
      give: avgPctFromRankings(tradingAway, rankings, "FT_PCT"),
      get: avgPctFromRankings(receiving, rankings, "FT_PCT"),
    },
  ];

  const awayValue = tradingAway.reduce((s, p) => s + (p.tradeValue ?? 0), 0);
  const recvValue = receiving.reduce((s, p) => s + (p.tradeValue ?? 0), 0);
  const tradeValueDelta = recvValue - awayValue;
  const ppgDelta = rows[0].get - rows[0].give;
  const apgDelta = rows[2].get - rows[2].give;

  const wins = rows.filter((r) => {
    const d = r.get - r.give;
    return r.invert ? d < -1e-9 : d > 1e-9;
  }).length;
  const losses = rows.filter((r) => {
    const d = r.get - r.give;
    return r.invert ? d > 1e-9 : d < -1e-9;
  }).length;

  return (
    <div className="mt-10">
      <div className="mb-4 flex items-baseline justify-between border-b border-line pb-3">
        <h2 className="text-[15px] font-semibold text-ink">Evaluation</h2>
        <span className="text-xs text-ink-faint">
          {tradingAway.length}-for-{receiving.length} · per-game production
        </span>
      </div>

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[1.35fr_1fr]">
        <TradeAnalysisLLM
          tradingAway={tradingAway}
          receiving={receiving}
          valueDelta={tradeValueDelta}
          ppgDelta={ppgDelta}
          apgDelta={apgDelta}
          llmResponse={llmResponse}
          llmLoading={llmLoading}
          llmError={llmError}
          onRetry={onRetry}
        />

        <section className="panel overflow-hidden">
          <div className="grid grid-cols-3 divide-x divide-line border-b border-line">
            <Stat label="Value" value={<Delta value={tradeValueDelta} digits={2} />} />
            <Stat
              label="Categories won"
              value={
                <span className="num text-ink">
                  {wins}
                  <span className="text-ink-ghost">–{losses}</span>
                </span>
              }
            />
            <Stat label="Points / game" value={<Delta value={ppgDelta} digits={1} />} />
          </div>

          <table className="w-full text-[13px]">
            <thead>
              <tr>
                <th className="label py-2 pl-4 text-left">Cat</th>
                <th className="label py-2 text-right">Give</th>
                <th className="label py-2 text-right">Get</th>
                <th className="label py-2 pr-3 text-right">Net</th>
                <th className="label w-[34%] py-2 pr-4">
                  <span className="sr-only">Change</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const d = r.get - r.give;
                const scale = Math.max(Math.abs(r.give), Math.abs(r.get), 1e-9);
                const rel = Math.min(1, Math.abs(d) / scale);
                const good = r.invert ? d < 0 : d > 0;
                const fmt = (n: number) => (r.pct ? (n * 100).toFixed(1) : n.toFixed(1));
                return (
                  <tr key={r.key} className="border-t border-line" title={r.plain}>
                    <td className="py-2 pl-4 font-medium text-ink-muted">{r.label}</td>
                    <td className="num py-2 text-right text-ink-faint">{fmt(r.give)}</td>
                    <td className="num py-2 text-right text-ink-faint">{fmt(r.get)}</td>
                    <td className="py-2 pr-3 text-right">
                      <Delta value={r.pct ? d * 100 : d} digits={1} invert={r.invert} />
                    </td>
                    <td className="py-2 pr-4">
                      <div className="relative h-1.5">
                        <span className="absolute left-1/2 top-[-3px] h-3 w-px bg-line-strong" aria-hidden />
                        {Math.abs(d) > 1e-9 && (
                          <span
                            className={cx(
                              "absolute top-0 h-full",
                              good ? "bg-win/80" : "bg-loss/80",
                              d > 0 ? "left-1/2 rounded-r-sm" : "right-1/2 rounded-l-sm"
                            )}
                            style={{ width: `${Math.max(2, rel * 50)}%` }}
                          />
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="border-t border-line px-4 py-2 text-2xs text-ink-ghost">
            Counting stats are summed per game. Percentages combine makes and attempts. Bars show the change relative to the larger side.
          </p>
        </section>
      </div>

      {otherTargets.length > 0 && (
        <section className="mt-4">
          <div className="mb-2 flex items-baseline gap-2">
            <h3 className="text-[13px] font-medium text-ink">Similar-value alternatives</h3>
            <span className="text-xs text-ink-faint">Players near the same value you could ask for instead</span>
          </div>
          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-md border border-line bg-line sm:grid-cols-4">
            {otherTargets.map((p) => (
              <button
                key={p.player_id}
                type="button"
                onClick={() => setStatsPlayerId(p.player_id)}
                className="min-w-0 bg-surface px-3 py-2.5 text-left transition-colors hover:bg-raised"
              >
                <div className="truncate text-[13px] text-ink">{p.name}</div>
                <div className="mt-0.5 flex items-center justify-between gap-2 text-xs text-ink-faint">
                  <span className="truncate">
                    {p.team ?? "—"}
                    <span className="num ml-1.5 text-ink-ghost">#{p.rank ?? "—"}</span>
                  </span>
                  <span className="num text-ink-muted">{p.trade_value_score.toFixed(2)}</span>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      <Modal open={Boolean(statsRow)} onClose={() => setStatsPlayerId(null)} labelledBy="target-player-stats-title" width="max-w-sm">
        {statsRow && (
          <>
            <div className="flex items-start justify-between gap-3 border-b border-line px-4 py-3">
              <div className="min-w-0">
                <h3 id="target-player-stats-title" className="truncate text-[15px] font-semibold text-ink">
                  {statsRow.full_name}
                </h3>
                <p className="mt-0.5 text-xs text-ink-faint">
                  {[statsRow.team_abbreviation, statsRow.position].filter(Boolean).join(" · ") || "—"}
                  {statsRow.rank != null && <span className="num ml-1.5">#{statsRow.rank}</span>}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setStatsPlayerId(null)}
                className="shrink-0 rounded p-1 text-ink-faint hover:bg-white/[0.06] hover:text-ink"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {(() => {
              const gp = statsRow.GP || 1;
              const pg = (v: number | undefined) => (v != null && gp > 0 ? (v / gp).toFixed(1) : "—");
              const pct = (v: number | undefined) => (v != null && !Number.isNaN(v) ? `${(v * 100).toFixed(1)}` : "—");
              const cells: [string, string][] = [
                ["GP", statsRow.GP != null ? String(statsRow.GP) : "—"],
                ["MPG", statsRow.MPG != null ? statsRow.MPG.toFixed(1) : "—"],
                ["FG%", pct(statsRow.FG_PCT)],
                ["FT%", pct(statsRow.FT_PCT)],
                ["PTS", pg(statsRow.PTS)],
                ["REB", pg(statsRow.REB)],
                ["AST", pg(statsRow.AST)],
                ["3PM", pg(statsRow.FG3M)],
                ["STL", pg(statsRow.STL)],
                ["BLK", pg(statsRow.BLK)],
                ["TOV", pg(statsRow.TOV)],
              ];
              return (
                <dl className="grid grid-cols-4 gap-px bg-line">
                  {cells.map(([label, val]) => (
                    <div key={label} className="bg-surface px-3 py-2.5">
                      <dt className="label">{label}</dt>
                      <dd className="num mt-1 text-[14px] text-ink">{val}</dd>
                    </div>
                  ))}
                  <div className="bg-surface" />
                </dl>
              );
            })()}
          </>
        )}
      </Modal>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="px-4 py-3">
      <div className="label">{label}</div>
      <div className="mt-1 text-[18px] font-medium leading-tight">{value}</div>
    </div>
  );
}
