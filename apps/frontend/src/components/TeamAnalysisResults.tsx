"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { RadarChart, Radar, PolarGrid, PolarAngleAxis, PolarRadiusAxis, ResponsiveContainer, Tooltip } from "recharts";
import {
  type TeamAnalysisResponse,
  type TradeTargetsLLMResponse,
  normalizeTopThreeTargets,
} from "@/lib/api";
import { Container, Notice, PageHeader, buttonClass, cx } from "@/components/ui";
import type { TeamAnalysisRosterEntry } from "@/lib/team-analysis-storage";

type CatKey = (typeof STAT_CATEGORIES)[number];

/** Which categories a free-text claim ("Low turnovers", "Bottom-third rebounding") is about. */
function categoriesInClaim(text: string): CatKey[] {
  const t = text.toLowerCase();
  const hits: CatKey[] = [];
  const add = (k: CatKey, re: RegExp) => re.test(t) && hits.push(k);
  add("PTS", /(?<!three[- ]|3[- ])\b(points?|scoring|scorers?|ppg)\b/);
  add("REB", /\b(rebound\w*|boards?|glass)\b/);
  add("AST", /\b(assists?|playmak\w*)\b/);
  add("3PM", /\b(threes?|three[- ]point\w*|3pm|3[- ]point\w*|3pt|perimeter shooting)\b/);
  add("STL", /\b(steals?)\b/);
  add("BLK", /(?<!building )\b(blocks?|rim protect\w*)\b/);
  add("TOV", /\b(turnovers?|tov|ball security)\b/);
  add("FG%", /\b(field goal\w*|fg%?|efficien\w*)\b/);
  add("FT%", /\b(free throw\w*|ft%?)\b/);
  return hits;
}

function shortName(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length < 2) return name;
  const last = parts.slice(1).join(" ");
  return `${parts[0][0]}. ${last}`;
}

const PCT_KEYS = { "FG%": ["FGM", "FGA"], "FT%": ["FTM", "FTA"] } as const;

type Contributor = { name: string; detail: string };

/** Top players behind a category: share of team total, or for FG%/FT% the highest-volume shooters. */
function contributors(roster: TeamAnalysisRosterEntry[], key: CatKey, n = 2): Contributor[] {
  if (key === "FG%" || key === "FT%") {
    const [made, att] = PCT_KEYS[key];
    return [...roster]
      .filter((r) => r.totals[att] > 0)
      .sort((a, b) => b.totals[att] - a.totals[att])
      .slice(0, n)
      .map((r) => ({ name: shortName(r.name), detail: `${((r.totals[made] / r.totals[att]) * 100).toFixed(0)}%` }));
  }
  const total = roster.reduce((s, r) => s + r.totals[key], 0);
  if (total <= 0) return [];
  return [...roster]
    .filter((r) => r.totals[key] > 0)
    .sort((a, b) => b.totals[key] - a.totals[key])
    .slice(0, n)
    .map((r) => ({ name: shortName(r.name), detail: `${Math.round((r.totals[key] / total) * 100)}%` }));
}

function ordinal(n: number): string {
  const v = Math.round(n);
  const s = ["th", "st", "nd", "rd"];
  const m = v % 100;
  return v + (s[(m - 20) % 10] || s[m] || s[0]);
}

const STAT_CATEGORIES = ["PTS", "REB", "AST", "3PM", "STL", "BLK", "TOV", "FG%", "FT%"] as const;

const CATEGORY_NAME: Record<string, string> = {
  PTS: "Points",
  REB: "Rebounds",
  AST: "Assists",
  "3PM": "Threes made",
  STL: "Steals",
  BLK: "Blocks",
  TOV: "Turnovers",
  "FG%": "Field goal %",
  "FT%": "Free throw %",
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function getProfileTotals(profile: TeamAnalysisResponse["profile"]): Record<string, number> {
  const raw = profile.category_totals;
  if (!raw || typeof raw !== "object") return {};
  const out: Record<string, number> = {};
  for (const k of STAT_CATEGORIES) {
    const v = (raw as Record<string, unknown>)[k];
    if (typeof v === "number") out[k] = v;
  }
  return out;
}

function tier(p: number) {
  if (p >= 85) return { label: "Elite", text: "text-win-text", bar: "bg-win" };
  if (p >= 65) return { label: "Strong", text: "text-win-text", bar: "bg-win/70" };
  if (p >= 45) return { label: "Average", text: "text-ink-muted", bar: "bg-ink-faint" };
  if (p >= 25) return { label: "Weak", text: "text-loss-text", bar: "bg-loss/70" };
  return { label: "Liability", text: "text-loss-text", bar: "bg-loss" };
}

function formatTotal(key: string, v: number | undefined): string {
  if (v == null) return "—";
  if (key.endsWith("%")) return v <= 1 ? `${(v * 100).toFixed(1)}` : v.toFixed(1);
  return Math.round(v).toLocaleString();
}

export interface TeamAnalysisResultsProps {
  teamAnalysis: TeamAnalysisResponse;
  llm: TradeTargetsLLMResponse | null;
  roster?: TeamAnalysisRosterEntry[];
}

export function TeamAnalysisResults({ teamAnalysis, llm, roster = [] }: TeamAnalysisResultsProps) {
  const { profile, league_comparison: lc } = teamAnalysis;
  const overallPct = lc.overall.percentile_estimate;
  const overallTier = tier(overallPct);
  const totals = getProfileTotals(profile);
  const overallScore = typeof profile.overall_score === "number" ? profile.overall_score : lc.overall.team_score;
  const topTargets = llm ? normalizeTopThreeTargets(llm.top_three_targets) : [];

  const categories = STAT_CATEGORIES.map((key) => ({
    key,
    pct: lc.categories[key]?.percentile_estimate ?? 50,
    total: totals[key],
  }));
  const radarData = categories.map((c) => ({ category: c.key, team: round2(c.pct), median: 50 }));
  const best = [...categories].sort((a, b) => b.pct - a.pct)[0];
  const worst = [...categories].sort((a, b) => a.pct - b.pct)[0];
  const pctOf = (k: CatKey) => lc.categories[k]?.percentile_estimate ?? 50;
  const hasRoster = roster.length > 0;
  const maxGp = Math.max(0, ...roster.map((r) => r.gp));
  const lowGp = roster.filter((r) => maxGp > 0 && r.gp < maxGp * 0.6);

  /** "STL 0th — led by J. Brown 31%, T. Maxey 22%" evidence under a written claim. */
  const evidenceFor = (text: string) => {
    const keys = categoriesInClaim(text);
    if (keys.length === 0) return null;
    return (
      <span className="mt-0.5 block space-y-0.5">
        {keys.map((k) => {
          const c = hasRoster ? contributors(roster, k) : [];
          return (
            <span key={k} className="block text-2xs text-ink-faint">
              <span className="num text-ink-muted">{k}</span>
              <span className={cx("num ml-1.5", tier(pctOf(k)).text)}>{ordinal(pctOf(k))} pct</span>
              {c.length > 0 && (
                <span>
                  {" "}
                  · {k.endsWith("%") ? "most attempts" : k === "TOV" ? "most from" : "led by"}{" "}
                  {c.map((x, i) => (
                    <span key={x.name}>
                      {i > 0 && ", "}
                      <span className="text-ink-muted">{x.name}</span> <span className="num">{x.detail}</span>
                    </span>
                  ))}
                </span>
              )}
            </span>
          );
        })}
      </span>
    );
  };

  const recommendations = [
    ...(llm?.top_improvements ?? []),
    ...(llm?.recommended_move_types ?? []),
    ...teamAnalysis.candidate_actions,
  ];
  const needs = teamAnalysis.trade_targets?.needs ?? [];
  const candidates = teamAnalysis.trade_targets?.candidates ?? [];

  return (
    <Container className="pb-20 pt-8">
      <PageHeader
        title={llm?.team_identity ? `Team analysis: ${llm.team_identity}` : "Team analysis"}
        description="Your roster compared with a simulated league drafted from the same player pool and settings."
        actions={
          <Link href="/trade-analyzer" className={buttonClass("secondary")}>
            Edit roster and re-run
          </Link>
        }
      />

      {/* Summary */}
      <section className="mt-6 grid gap-px overflow-hidden rounded-md border border-line bg-line md:grid-cols-[240px_1fr]">
        <div className="bg-surface p-5">
          <div className="label">Overall percentile</div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className={cx("num text-[44px] font-medium leading-none tracking-tight", overallTier.text)}>
              {overallPct.toFixed(0)}
            </span>
            <span className="text-xs text-ink-faint">/ 100</span>
          </div>
          <div className="mt-2 text-[13px] text-ink">{overallTier.label}</div>
          <dl className="mt-5 space-y-1.5 border-t border-line pt-4 text-xs">
            <div className="flex justify-between">
              <dt className="text-ink-faint">Roster value</dt>
              <dd className="num text-ink">{overallScore.toFixed(1)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-ink-faint">Best category</dt>
              <dd className="text-ink">
                {best?.key} <span className="num text-ink-faint">{best && ordinal(best.pct)}</span>
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-ink-faint">Weakest category</dt>
              <dd className="text-ink">
                {worst?.key} <span className="num text-ink-faint">{worst && ordinal(worst.pct)}</span>
              </dd>
            </div>
            {hasRoster && (
              <div className="flex justify-between">
                <dt className="text-ink-faint">Players</dt>
                <dd className="num text-ink">{roster.length}</dd>
              </div>
            )}
          </dl>
        </div>
        <div className="bg-surface p-5">
          <div className="label mb-2">Summary</div>
          <p className="max-w-[68ch] text-[14px] leading-[1.65] text-ink">
            {llm?.narrative_summary ??
              `Your roster ranks around the ${ordinal(overallPct)} percentile overall. Strongest in ${best?.key}, weakest in ${worst?.key}.`}
          </p>
          {(llm?.strengths?.length || llm?.weaknesses?.length) && (
            <div className="mt-5 grid gap-5 sm:grid-cols-2">
              <TagList title="Strengths" items={llm?.strengths ?? []} marker="+" tone="text-win-text" evidence={evidenceFor} />
              <TagList title="Weaknesses" items={llm?.weaknesses ?? []} marker="−" tone="text-loss-text" evidence={evidenceFor} />
            </div>
          )}
        </div>
      </section>

      {/* Categories */}
      <section className="mt-4 grid items-start gap-4 lg:grid-cols-[1fr_340px]">
        <div className="panel overflow-hidden">
          <div className="flex items-baseline justify-between border-b border-line px-4 py-3">
            <h2 className="text-[13px] font-semibold text-ink">By category</h2>
            <span className="text-xs text-ink-faint">
              Percentile vs. simulated league · 50 = median team{hasRoster && " · share of your team total"}
            </span>
          </div>
          <table className="w-full text-[13px]">
            <thead>
              <tr>
                <th className="label py-2 pl-4 text-left">Category</th>
                <th className="label py-2 text-right" title="Per-game rate × 70 games, summed across the roster">Projected</th>
                <th className="label w-[34%] px-4 py-2 text-left">Percentile</th>
                {hasRoster && <th className="label hidden py-2 text-left md:table-cell">Driven by</th>}
                <th className="label py-2 pr-4 text-right">Rating</th>
              </tr>
            </thead>
            <tbody>
              {categories.map((c) => {
                const t = tier(c.pct);
                return (
                  <tr key={c.key} className="border-t border-line">
                    <td className="py-2.5 pl-4">
                      <span className="num mr-2 inline-block w-8 text-xs font-medium text-ink">{c.key}</span>
                      <span className="hidden text-xs text-ink-faint sm:inline">{CATEGORY_NAME[c.key]}</span>
                    </td>
                    <td className="num py-2.5 text-right text-ink-muted">{formatTotal(c.key, c.total)}</td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-3">
                        <div className="relative h-1.5 flex-1 rounded-full bg-raised">
                          <span className="absolute left-1/2 top-[-3px] h-3 w-px bg-ink-ghost" aria-hidden />
                          <span
                            className={cx("absolute left-0 top-0 h-full rounded-full", t.bar)}
                            style={{ width: `${Math.max(2, Math.min(100, c.pct))}%` }}
                          />
                        </div>
                        <span className="num w-7 text-right text-xs text-ink">{c.pct.toFixed(0)}</span>
                      </div>
                    </td>
                    {hasRoster && (
                      <td className="hidden py-2.5 text-xs text-ink-faint md:table-cell">
                        {contributors(roster, c.key).map((x, i) => (
                          <span key={x.name} className="whitespace-nowrap">
                            {i > 0 && <span className="text-ink-ghost">, </span>}
                            <span className="text-ink-muted">{x.name}</span> <span className="num">{x.detail}</span>
                          </span>
                        ))}
                      </td>
                    )}
                    <td className={cx("py-2.5 pr-4 text-right text-xs", t.text)}>{t.label}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="panel">
          <div className="border-b border-line px-4 py-3">
            <h2 className="text-[13px] font-semibold text-ink">Shape</h2>
          </div>
          <div className="px-2 py-3">
            <ResponsiveContainer width="100%" height={280}>
              <RadarChart data={radarData} outerRadius="72%">
                <PolarGrid stroke="#24242a" />
                <PolarAngleAxis dataKey="category" tick={{ fill: "#a1a1aa", fontSize: 11 }} />
                <PolarRadiusAxis domain={[0, 100]} tick={false} axisLine={false} />
                <Tooltip
                  contentStyle={{ background: "#18181c", border: "1px solid #33333b", borderRadius: 6, fontSize: 12 }}
                  labelStyle={{ color: "#ededf0" }}
                  itemStyle={{ color: "#a1a1aa" }}
                  formatter={(v: number | string) => round2(Number(v)).toFixed(0)}
                />
                <Radar name="League median" dataKey="median" stroke="#52525b" strokeDasharray="3 3" fill="none" isAnimationActive={false} />
                <Radar name="Your team" dataKey="team" stroke="#f26b1d" strokeWidth={1.5} fill="#f26b1d" fillOpacity={0.18} isAnimationActive={false} />
              </RadarChart>
            </ResponsiveContainer>
            <div className="flex justify-center gap-4 pb-1 text-2xs text-ink-faint">
              <span className="flex items-center gap-1.5">
                <span className="h-0.5 w-3 bg-accent" /> Your team
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-0 w-3 border-t border-dashed border-ink-ghost" /> League median
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Roster */}
      <section className="panel mt-4 overflow-hidden">
        <div className="flex items-baseline justify-between border-b border-line px-4 py-3">
          <h2 className="text-[13px] font-semibold text-ink">
            Roster analyzed
            {hasRoster && <span className="num ml-2 font-normal text-ink-faint">{roster.length} players</span>}
          </h2>
          <span className="text-xs text-ink-faint">Per game · season to date</span>
        </div>
        {!hasRoster ? (
          <p className="px-4 py-6 text-[13px] text-ink-faint">
            This result was saved before rosters were recorded.{" "}
            <Link href="/trade-analyzer" className="link">
              Re-run the analysis
            </Link>{" "}
            to see which players drive each category.
          </p>
        ) : (
          <>
            {lowGp.length > 0 && (
              <div className="border-b border-line px-4 py-3">
                <Notice tone="warn">
                  {lowGp.map((r) => r.name).join(", ")} {lowGp.length === 1 ? "has" : "have"} played well under the
                  team&apos;s games. Projections use per-game rates over a 70-game season, so missed games don&apos;t count
                  against them, but a small sample can overstate a hot or cold start.
                </Notice>
              </div>
            )}
            <div className="overflow-x-auto">
              <table className="w-full text-[13px]">
                <thead>
                  <tr>
                    <th className="label py-2 pl-4 text-left">Slot</th>
                    <th className="label py-2 text-left">Player</th>
                    {["GP", "PTS", "REB", "AST", "3PM", "STL", "BLK", "TOV", "FG%", "FT%", "Value"].map((h) => (
                      <th key={h} className={cx("label py-2 text-right", h === "Value" ? "pr-4" : "px-2")}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {roster.map((r) => {
                    const gp = r.gp || 0;
                    const pg = (v: number) => (gp > 0 ? (v / gp).toFixed(1) : "—");
                    const pct = (m: number, a: number) => (a > 0 ? ((m / a) * 100).toFixed(1) : "—");
                    const low = lowGp.includes(r);
                    return (
                      <tr key={r.player_id} className="border-t border-line">
                        <td className="num py-2 pl-4 text-2xs text-ink-ghost">{r.slot === "BENCH" ? "BN" : r.slot}</td>
                        <td className="whitespace-nowrap py-2 pr-3">
                          <span className="text-ink">{r.name}</span>
                          <span className="ml-2 text-xs text-ink-ghost">
                            {[r.team, r.position].filter(Boolean).join(" · ")}
                          </span>
                        </td>
                        <td className={cx("num px-2 py-2 text-right", low ? "text-even-text" : "text-ink-faint")}>
                          {gp || "—"}
                        </td>
                        {(["PTS", "REB", "AST", "3PM", "STL", "BLK", "TOV"] as const).map((k) => (
                          <td key={k} className="num px-2 py-2 text-right text-ink-muted">
                            {pg(r.totals[k])}
                          </td>
                        ))}
                        <td className="num px-2 py-2 text-right text-ink-muted">{pct(r.totals.FGM, r.totals.FGA)}</td>
                        <td className="num px-2 py-2 text-right text-ink-muted">{pct(r.totals.FTM, r.totals.FTA)}</td>
                        <td className="num py-2 pr-4 text-right text-ink">{r.value.toFixed(2)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {/* Actions */}
      <section className="mt-4 grid items-start gap-4 lg:grid-cols-2">
        <div className="panel overflow-hidden">
          <div className="flex items-baseline justify-between border-b border-line px-4 py-3">
            <h2 className="text-[13px] font-semibold text-ink">What to do next</h2>
            {needs.length > 0 && (
              <span className="text-xs text-ink-faint">
                Needs{" "}
                {needs.map((n) => (
                  <span key={n} className="num ml-1 rounded-sm border border-line-strong px-1 py-px text-2xs text-ink-muted">
                    {n}
                  </span>
                ))}
              </span>
            )}
          </div>
          {recommendations.length === 0 ? (
            <p className="px-4 py-6 text-[13px] text-ink-faint">No recommendations for this roster.</p>
          ) : (
            <ol className="divide-y divide-line">
              {recommendations.map((t, i) => (
                <li key={`${i}-${t}`} className="px-4 py-2.5 text-[13px] leading-relaxed text-ink-muted">
                  {t}
                </li>
              ))}
            </ol>
          )}
          {(teamAnalysis.flags.length > 0 || (llm?.insights.length ?? 0) > 0) && (
            <div className="border-t border-line px-4 py-3">
              <div className="label mb-2">Flags</div>
              <ul className="space-y-1.5">
                {teamAnalysis.flags.map((f) => (
                  <li key={f} className="flex gap-2 text-xs leading-relaxed text-ink-muted">
                    <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-even" aria-hidden />
                    {f}
                  </li>
                ))}
                {llm?.insights.map((f, i) => (
                  <li key={`ins-${i}`} className="flex gap-2 text-xs leading-relaxed text-ink-muted">
                    <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-ink-faint" aria-hidden />
                    {f}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <div className="panel overflow-hidden">
          <div className="border-b border-line px-4 py-3">
            <h2 className="text-[13px] font-semibold text-ink">Trade targets</h2>
            {llm?.summary && topTargets.length > 0 && <p className="mt-1 text-xs text-ink-faint">{llm.summary}</p>}
          </div>

          {topTargets.length > 0 ? (
            <>
              <ol className="divide-y divide-line">
                {topTargets.map((t) => (
                  <li key={`${t.rank}-${t.name}`} className="flex gap-3 px-4 py-3">
                    <span className="num shrink-0 text-xs leading-5 text-accent-text">{t.rank}</span>
                    <div className="min-w-0">
                      <div className="text-[13px] font-medium text-ink">{t.name}</div>
                      <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">{t.why_fit}</p>
                      <p className="mt-1 text-xs leading-relaxed text-ink-faint">
                        <span className="text-ink-ghost">How: </span>
                        {t.trade_construction}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
              {llm?.constraint_acknowledgment && (
                <p className="border-t border-line px-4 py-2.5 text-2xs text-ink-ghost">{llm.constraint_acknowledgment}</p>
              )}
            </>
          ) : candidates.length > 0 ? (
            <table className="w-full text-[13px]">
              <thead>
                <tr>
                  <th className="label py-2 pl-4 text-left">Player</th>
                  <th className="label py-2 text-left">Pos</th>
                  <th className="label py-2 text-right">Fit</th>
                  <th className="label py-2 pr-4 text-right">Value</th>
                </tr>
              </thead>
              <tbody>
                {candidates.slice(0, 12).map((c) => (
                  <tr key={c.player_id} className="border-t border-line">
                    <td className="py-2 pl-4 text-ink">
                      {c.name}
                      {c.team && <span className="ml-2 text-xs text-ink-ghost">{c.team}</span>}
                    </td>
                    <td className="py-2 text-xs text-ink-faint">{c.position}</td>
                    <td className="num py-2 text-right text-ink-muted">{c.fit_score.toFixed(2)}</td>
                    <td className="num py-2 pr-4 text-right text-ink-muted">{c.trade_value.toFixed(1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="px-4 py-6 text-[13px] text-ink-faint">
              {teamAnalysis.trade_targets?.summary_for_prompt?.note ?? "No trade targets found for this roster."}
            </p>
          )}
        </div>
      </section>
    </Container>
  );
}

function TagList({
  title,
  items,
  marker,
  tone,
  evidence,
}: {
  title: string;
  items: string[];
  marker: string;
  tone: string;
  evidence?: (text: string) => ReactNode;
}) {
  if (items.length === 0) return null;
  return (
    <div>
      <div className="label mb-2">{title}</div>
      <ul className="space-y-1.5">
        {items.map((t, i) => (
          <li key={i} className="flex gap-2 text-[13px] leading-relaxed text-ink-muted">
            <span className={cx("num shrink-0", tone)} aria-hidden>
              {marker}
            </span>
            <span className="min-w-0">
              {t}
              {evidence?.(t)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
