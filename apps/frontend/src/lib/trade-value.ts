/**
 * Value score for the Player Rankings "Value" column and every trade feature.
 *
 * - "general": standard 9-category value. Each category is a per-game z-score; FG% and FT% use
 *   volume-weighted impact ((pct − league pct) × attempts) so low-volume shooters don't dominate.
 * - "saved": the user's league. Points leagues score real fantasy points per game from their
 *   weights; category leagues use only the categories they enabled.
 *
 * Players with GP = 0 are excluded from league means/spreads and score at the bottom of the pool.
 * Low-GP players are shrunk toward the league average (see {@link DEFAULT_GP_SHRINKAGE_K}).
 */
import type { RankingRow } from "@/lib/api";
import { getLeagueSettings, getSavedPointsWeights, type PointsSettings } from "@/lib/league-settings";

/** Matches Player Rankings "Standard 9-cat" vs "My league" toggle. */
export type RankingValueFormat = "general" | "saved";

/**
 * Prior "games" for GP shrinkage: low-GP players are pulled toward league average per stat.
 * Formula per stat: (GP/(GP+k))*raw + (k/(GP+k))*leagueAvg.
 */
export const DEFAULT_GP_SHRINKAGE_K = 15;

export interface TradeValueOptions {
  /** Use the user's saved league (points weights or enabled categories) when available. */
  useSavedWeights?: boolean;
  /** Set to 0 to disable GP adjustment. Default {@link DEFAULT_GP_SHRINKAGE_K}. */
  gpShrinkageK?: number;
}

export interface RankingValueComputeOptions {
  /** Set to 0 to disable GP adjustment. Default {@link DEFAULT_GP_SHRINKAGE_K}. */
  gpShrinkageK?: number;
}

type CatKey = "PTS" | "REB" | "AST" | "STL" | "BLK" | "FG3M" | "TOV" | "FG" | "FT" | "DD2" | "TD3";
const STANDARD_CATS: CatKey[] = ["PTS", "REB", "AST", "STL", "BLK", "FG3M", "TOV", "FG", "FT"];

/** League-settings category names → internal keys. */
const CATEGORY_NAME_TO_KEY: Record<string, CatKey> = {
  "Points (PTS)": "PTS",
  "Assists (AST)": "AST",
  "Rebounds (REB)": "REB",
  "Steals (STL)": "STL",
  "Blocks (BLK)": "BLK",
  "Turnovers (TO)": "TOV",
  "Field Goal % (FG%)": "FG",
  "Free Throw % (FT%)": "FT",
  "3-Pointers Made (3PM)": "FG3M",
  "Double-Doubles": "DD2",
  "Triple-Doubles": "TD3",
};

/** Points-settings keys → ranking row stat. Technical/flagrant fouls aren't in the data. */
const POINTS_STAT: Record<string, string> = {
  points: "PTS",
  assists: "AST",
  rebounds: "REB",
  offensiveRebounds: "OREB",
  defensiveRebounds: "DREB",
  steals: "STL",
  blocks: "BLK",
  turnovers: "TOV",
  fieldGoalsMade: "FGM",
  fieldGoalsAttempted: "FGA",
  freeThrowsMade: "FTM",
  freeThrowsAttempted: "FTA",
  threePointersMade: "FG3M",
  doubleDoubles: "DD2",
  tripleDoubles: "TD3",
  minutesPlayed: "MIN",
};

function num(row: RankingRow, key: string): number {
  const v = (row as unknown as Record<string, unknown>)[key];
  return typeof v === "number" && Number.isFinite(v) ? v : 0;
}

function gamesPlayed(row: RankingRow): number {
  return Math.max(0, num(row, "GP"));
}

function shrink(raw: number, gp: number, leagueAvg: number, k: number): number {
  if (k <= 0) return raw;
  return (gp / (gp + k)) * raw + (k / (gp + k)) * leagueAvg;
}

function meanStd(values: number[]): { mean: number; std: number } {
  const n = values.length;
  if (!n) return { mean: 0, std: 1 };
  const mean = values.reduce((a, b) => a + b, 0) / n;
  const variance = values.reduce((s, v) => s + (v - mean) ** 2, 0) / n;
  return { mean, std: Math.sqrt(variance) || 1e-6 };
}

/** Bottom-of-pool score for players with no games this season. */
function fillUnplayed(rankings: RankingRow[], out: Map<number, number>): void {
  let min = Infinity;
  for (const v of out.values()) min = Math.min(min, v);
  const floor = Number.isFinite(min) ? min : 0;
  for (const r of rankings) if (!out.has(r.player_id)) out.set(r.player_id, floor);
}

/** Category value: average of per-category z-scores over the active categories. */
function categoryValues(rankings: RankingRow[], cats: CatKey[], k: number): Map<number, number> {
  const played = rankings.filter((r) => gamesPlayed(r) > 0);
  const out = new Map<number, number>();
  if (!played.length || !cats.length) {
    fillUnplayed(rankings, out);
    return out;
  }

  // League shooting percentages from totals (volume-weighted).
  const sum = (key: string) => played.reduce((s, r) => s + num(r, key), 0);
  const lgFg = sum("FGA") > 0 ? sum("FGM") / sum("FGA") : 0;
  const lgFt = sum("FTA") > 0 ? sum("FTM") / sum("FTA") : 0;

  const rawPerGame = (r: RankingRow, c: CatKey): number => {
    const gp = gamesPlayed(r);
    if (c === "FG") return (num(r, "FGM") - lgFg * num(r, "FGA")) / gp;
    if (c === "FT") return (num(r, "FTM") - lgFt * num(r, "FTA")) / gp;
    return num(r, c) / gp;
  };

  const adjusted = new Map<number, Partial<Record<CatKey, number>>>();
  const stats: Partial<Record<CatKey, { mean: number; std: number }>> = {};
  for (const c of cats) {
    const raw = played.map((r) => rawPerGame(r, c));
    const lgAvg = raw.reduce((a, b) => a + b, 0) / raw.length;
    const adj = played.map((r, i) => shrink(raw[i], gamesPlayed(r), lgAvg, k));
    played.forEach((r, i) => {
      const rec = adjusted.get(r.player_id) ?? {};
      rec[c] = adj[i];
      adjusted.set(r.player_id, rec);
    });
    stats[c] = meanStd(adj);
  }

  for (const r of played) {
    const rec = adjusted.get(r.player_id) ?? {};
    let total = 0;
    for (const c of cats) {
      const { mean, std } = stats[c]!;
      const v = rec[c] ?? mean;
      total += c === "TOV" ? (mean - v) / std : (v - mean) / std;
    }
    out.set(r.player_id, total / cats.length);
  }
  fillUnplayed(rankings, out);
  return out;
}

/** Points value: fantasy points per game from the user's weights, GP-shrunk, then standardized. */
function pointsValues(rankings: RankingRow[], weights: PointsSettings, k: number): Map<number, number> {
  const played = rankings.filter((r) => gamesPlayed(r) > 0);
  const out = new Map<number, number>();
  if (!played.length) {
    fillUnplayed(rankings, out);
    return out;
  }
  const fpg = (r: RankingRow) => {
    let total = 0;
    for (const [setting, stat] of Object.entries(POINTS_STAT)) {
      const w = weights[setting];
      if (typeof w === "number" && w !== 0) total += w * num(r, stat);
    }
    return total / gamesPlayed(r);
  };
  const raw = played.map(fpg);
  const lgAvg = raw.reduce((a, b) => a + b, 0) / raw.length;
  const adj = played.map((r, i) => shrink(raw[i], gamesPlayed(r), lgAvg, k));
  const { mean, std } = meanStd(adj);
  played.forEach((r, i) => out.set(r.player_id, (adj[i] - mean) / std));
  fillUnplayed(rankings, out);
  return out;
}

/** Enabled categories from saved category-league settings, or null if none are saved. */
function savedCategoryKeys(): CatKey[] | null {
  const s = getLeagueSettings();
  if (!s || s.leagueFormat !== "category" || !Array.isArray(s.categories)) return null;
  const keys = s.categories
    .filter((c) => c.enabled)
    .map((c) => CATEGORY_NAME_TO_KEY[c.name])
    .filter((k): k is CatKey => Boolean(k));
  return keys.length ? keys : null;
}

/** True when the user has saved settings that change value (points weights or a category list). */
export function hasSavedLeagueValueSettings(): boolean {
  return Boolean(getSavedPointsWeights() || savedCategoryKeys());
}

/**
 * Value score for the given format. "saved" falls back to the standard 9-cat value when no
 * league settings are saved.
 */
export function computeRankingValueScores(
  rankings: RankingRow[],
  format: RankingValueFormat,
  computeOpts?: RankingValueComputeOptions
): Map<number, number> {
  const k = computeOpts?.gpShrinkageK ?? DEFAULT_GP_SHRINKAGE_K;
  if (format === "saved") {
    const points = getSavedPointsWeights();
    if (points) return pointsValues(rankings, points, k);
    const cats = savedCategoryKeys();
    if (cats) return categoryValues(rankings, cats, k);
  }
  return categoryValues(rankings, STANDARD_CATS, k);
}

/** Trade features use the user's league when saved; otherwise standard 9-cat value. */
export function computeTradeValues(rankings: RankingRow[], options: TradeValueOptions = {}): Map<number, number> {
  const { useSavedWeights = false, gpShrinkageK } = options;
  return computeRankingValueScores(rankings, useSavedWeights ? "saved" : "general", {
    gpShrinkageK: gpShrinkageK ?? DEFAULT_GP_SHRINKAGE_K,
  });
}
