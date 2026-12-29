/**
 * Build payloads for POST /team/analyze from Trade Analyzer roster + rankings.
 */
import type { RankingRow, TeamAnalyzeRosterPlayer } from "@/lib/api";
import { eligiblePositionsForDraft, projectionsFromRankingRow } from "@/lib/draft-sim";
import type { FantasyPlayer } from "@/types/players";
import type { TeamAnalysisRosterEntry } from "@/lib/team-analysis-storage";

/** Trade value by player id for ``POST /team/analyze`` ``player_values`` (full rankings coverage). */
export function buildPlayerTradeValuesMap(
  rankings: RankingRow[],
  tradeValueMap: Map<number, number>
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const row of rankings) {
    const v = tradeValueMap.get(row.player_id);
    if (v != null && !Number.isNaN(v)) {
      out[String(row.player_id)] = v;
    }
  }
  return out;
}

export function buildRosterPlayersForTeamAnalysis(
  rosterSlots: { position: string; player: FantasyPlayer | null }[],
  rankings: RankingRow[],
  tradeValueMap: Map<number, number>
): {
  roster_players: TeamAnalyzeRosterPlayer[];
  roster_slots: { slot_label: string; player_id: string | null }[];
} {
  const byId = new Map(rankings.map((r) => [r.player_id, r]));
  const roster_slots = rosterSlots.filter((s) => s.position !== "IL").map((s) => ({
    slot_label: s.position,
    player_id: s.player?.id ?? null,
  }));

  const seen = new Set<string>();
  const roster_players: TeamAnalyzeRosterPlayer[] = [];

  for (const slot of rosterSlots) {
    // IL players don't count toward weekly totals, so they're left out of the comparison.
    if (!slot.player || slot.position === "IL") continue;
    const pid = slot.player.id;
    if (seen.has(pid)) continue;
    seen.add(pid);
    const idNum = parseInt(pid, 10);
    const row = byId.get(idNum);
    const val = tradeValueMap.get(idNum) ?? 0;
    const elig = eligiblePositionsForDraft(row?.position ?? slot.player.position);
    const proj = row ? projectionsFromRankingRow(row) : {};
    roster_players.push({
      player_id: pid,
      name: slot.player.name ?? row?.full_name ?? "",
      eligible_positions: elig,
      value: val,
      ...proj,
    });
  }

  return { roster_players, roster_slots };
}

/** Per-player snapshot saved with results, so the results page can show and cite the roster. */
export function buildRosterSnapshot(
  rosterSlots: { position: string; player: FantasyPlayer | null }[],
  rankings: RankingRow[],
  tradeValueMap: Map<number, number>
): TeamAnalysisRosterEntry[] {
  const byId = new Map(rankings.map((r) => [r.player_id, r]));
  const out: TeamAnalysisRosterEntry[] = [];
  const seen = new Set<string>();
  for (const slot of rosterSlots) {
    const p = slot.player;
    if (!p || seen.has(p.id)) continue;
    seen.add(p.id);
    const idNum = parseInt(p.id, 10);
    const row = byId.get(idNum);
    const n = (v: number | undefined) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
    out.push({
      slot: slot.position,
      player_id: p.id,
      name: row?.full_name ?? p.name,
      team: row?.team_abbreviation ?? p.team,
      position: row?.position ?? p.position,
      gp: n(row?.GP),
      mpg: row?.MPG,
      value: tradeValueMap.get(idNum) ?? 0,
      totals: {
        PTS: n(row?.PTS),
        REB: n(row?.REB),
        AST: n(row?.AST),
        "3PM": n(row?.FG3M),
        STL: n(row?.STL),
        BLK: n(row?.BLK),
        TOV: n(row?.TOV),
        FGM: n(row?.FGM),
        FGA: n(row?.FGA),
        FTM: n(row?.FTM),
        FTA: n(row?.FTA),
      },
    });
  }
  return out;
}
