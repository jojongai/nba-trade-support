import {
  type TeamAnalysisResponse,
  type TradeTargetsLLMResponse,
  normalizeTopThreeTargets,
} from "@/lib/api";

export const TEAM_ANALYSIS_RESULTS_STORAGE_KEY = "nba-trade-support/team-analysis-results";

/** Snapshot of one rostered player at analysis time, so results can cite who drives each category. */
export type TeamAnalysisRosterEntry = {
  slot: string;
  player_id: string;
  name: string;
  team?: string;
  position?: string;
  gp: number;
  mpg?: number;
  value: number;
  /** Season-to-date totals (what the analysis compares). */
  totals: {
    PTS: number;
    REB: number;
    AST: number;
    "3PM": number;
    STL: number;
    BLK: number;
    TOV: number;
    FGM: number;
    FGA: number;
    FTM: number;
    FTA: number;
  };
};

export type TeamAnalysisResultsPayload = {
  teamAnalysis: TeamAnalysisResponse;
  llm: TradeTargetsLLMResponse | null;
  /** Absent in payloads saved before the roster snapshot existed. */
  roster?: TeamAnalysisRosterEntry[];
};

export function saveTeamAnalysisResultsPayload(data: TeamAnalysisResultsPayload): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(TEAM_ANALYSIS_RESULTS_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // ignore quota / private mode
  }
}

export function loadTeamAnalysisResultsPayload(): TeamAnalysisResultsPayload | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(TEAM_ANALYSIS_RESULTS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return null;
    const o = parsed as Partial<TeamAnalysisResultsPayload>;
    if (!o.teamAnalysis || typeof o.teamAnalysis !== "object") return null;
    const llmRaw = o.llm ?? null;
    return {
      teamAnalysis: o.teamAnalysis as TeamAnalysisResponse,
      roster: Array.isArray(o.roster) ? (o.roster as TeamAnalysisRosterEntry[]) : undefined,
      llm:
        llmRaw && typeof llmRaw === "object"
          ? {
              ...llmRaw,
              top_three_targets: normalizeTopThreeTargets(llmRaw.top_three_targets),
            }
          : null,
    };
  } catch {
    return null;
  }
}
