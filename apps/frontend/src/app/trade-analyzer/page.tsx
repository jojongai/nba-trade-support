"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { X, Plus, RotateCcw, BarChart3, Check, ChevronDown } from "lucide-react";
import { getLeagueSettings, DEFAULT_ROSTER_SETTINGS, type RosterSettings } from "@/lib/league-settings";
import {
  fetchRankings,
  fetchTeams,
  fetchTradeAnalysis,
  fetchDraftSimulate,
  fetchTeamAnalyze,
  fetchTradeTargetsLLM,
  normalizeTopThreeTargets,
  type DraftSimulateTeam,
  type LeagueBenchmarksApi,
  type RankingRow,
  type Team,
  type TeamAnalysisResponse,
  type TradeTargetsLLMResponse,
} from "@/lib/api";
import {
  buildDraftPlayerPoolFromRankings,
  DEFAULT_DRAFT_POSITION_MINS,
} from "@/lib/draft-sim";
import {
  benchmarksHaveCategoryDistributions,
  buildDraftSimulationFingerprint,
  clearDraftSimCache,
  readDraftSimCache,
  writeDraftSimCache,
} from "@/lib/draft-sim-cache";
import {
  buildPlayerTradeValuesMap,
  buildRosterPlayersForTeamAnalysis,
  buildRosterSnapshot,
} from "@/lib/team-analysis";
import { saveTeamAnalysisResultsPayload } from "@/lib/team-analysis-storage";
import { buildTradeContextForLLM } from "@/lib/trade-context";
import { isLLMTradeResponse, type LLMTradeResponse } from "@/lib/llm-response";
import { computeTradeValues } from "@/lib/trade-value";
import { nameMatches } from "@/lib/search";
import type { FantasyPlayer } from "@/types/players";
import { PlayerCard } from "@/components/PlayerCard";
import { PlayerSearch } from "@/components/PlayerSearch";
import {
  Button,
  Container,
  Delta,
  EmptyState,
  Modal,
  Notice,
  PageHeader,
  PanelHeader,
  Spinner,
  buttonClass,
  cx,
} from "@/components/ui";
import dynamic from "next/dynamic";

const TradeEvaluation = dynamic(
  () => import("@/components/TradeEvaluation").then((m) => ({ default: m.TradeEvaluation })),
  { ssr: false }
);

type RosterSlotLabel = "PG" | "SG" | "SF" | "PF" | "C" | "G" | "F" | "UTIL" | "BENCH" | "IL";

interface RosterPosition {
  position: RosterSlotLabel;
  player: FantasyPlayer | null;
  eligiblePositions: string[];
}

const POSITION_ELIGIBLE: Record<RosterSlotLabel, string[]> = {
  PG: ["PG"],
  SG: ["SG"],
  SF: ["SF"],
  PF: ["PF"],
  C: ["C"],
  G: ["PG", "SG"],
  F: ["SF", "PF"],
  UTIL: ["PG", "SG", "SF", "PF", "C"],
  BENCH: ["PG", "SG", "SF", "PF", "C"],
  IL: ["PG", "SG", "SF", "PF", "C"],
};

const ROSTER_KEYS: (keyof RosterSettings)[] = [
  "pg", "sg", "sf", "pf", "c", "g", "f", "util", "bench",
];

const KEY_TO_SLOT_LABEL: Record<keyof RosterSettings, RosterSlotLabel> = {
  pg: "PG",
  sg: "SG",
  sf: "SF",
  pf: "PF",
  c: "C",
  g: "G",
  f: "F",
  util: "UTIL",
  bench: "BENCH",
};

function buildRosterSlots(rosterSettings: RosterSettings): RosterPosition[] {
  const slots: RosterPosition[] = [];
  for (const key of ROSTER_KEYS) {
    const label = KEY_TO_SLOT_LABEL[key];
    const count = Math.max(0, Number(rosterSettings[key]) || 0);
    const eligible = POSITION_ELIGIBLE[label];
    for (let i = 0; i < count; i++) {
      slots.push({ position: label, player: null, eligiblePositions: eligible });
    }
  }
  return slots;
}

function rankingRowToFantasyPlayer(
  row: RankingRow,
  tradeValueMap: Map<number, number>
): FantasyPlayer {
  const tradeValue = tradeValueMap.get(row.player_id);
  return {
    id: String(row.player_id),
    name: row.full_name,
    team: row.team_abbreviation,
    position: row.position,
    fantasRank: row.rank,
    ppg: row.PTS != null && (row.GP ?? 0) > 0 ? Math.round((row.PTS / row.GP!) * 10) / 10 : undefined,
    rpg: row.REB != null && (row.GP ?? 0) > 0 ? Math.round((row.REB / row.GP!) * 10) / 10 : undefined,
    apg: row.AST != null && (row.GP ?? 0) > 0 ? Math.round((row.AST / row.GP!) * 10) / 10 : undefined,
    tradeValue: tradeValue != null ? Math.round(tradeValue * 100) / 100 : undefined,
  };
}

/** API returns G, F, C, G-F, F-C, etc. Map to fantasy positions (PG, SG, SF, PF, C) for slot eligibility. */
const API_POSITION_TO_FANTASY: Record<string, string[]> = {
  G: ["PG", "SG"],
  F: ["SF", "PF"],
  C: ["C"],
  "G-F": ["PG", "SG", "SF", "PF"],
  "F-G": ["PG", "SG", "SF", "PF"],
  "F-C": ["SF", "PF", "C"],
  "C-F": ["SF", "PF", "C"],
};
const ALL_FANTASY_POSITIONS = ["PG", "SG", "SF", "PF", "C"];

function getFantasyPositionsForApiPosition(apiPosition: string | undefined): string[] {
  const key = (apiPosition || "").trim();
  if (!key || key === "—") return ALL_FANTASY_POSITIONS; // unknown/missing -> eligible everywhere
  const mapped = API_POSITION_TO_FANTASY[key];
  return mapped ?? ALL_FANTASY_POSITIONS;
}

const TRADE_ANALYZER_STORAGE_KEY = "nba-trade-support/trade-analyzer-state";

function getTradeAnalyzerState(): {
  roster: (FantasyPlayer | null)[];
  /** Slot label for each roster entry (added later; older saves lack it). */
  slots?: string[];
  tradingAway: FantasyPlayer[];
  receiving: FantasyPlayer[];
} | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(TRADE_ANALYZER_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return null;
    const o = parsed as { roster?: unknown[]; slots?: unknown[]; tradingAway?: unknown[]; receiving?: unknown[] };
    return {
      roster: Array.isArray(o.roster) ? (o.roster as (FantasyPlayer | null)[]) : [],
      slots: Array.isArray(o.slots) ? o.slots.map(String) : undefined,
      tradingAway: Array.isArray(o.tradingAway) ? (o.tradingAway as FantasyPlayer[]) : [],
      receiving: Array.isArray(o.receiving) ? (o.receiving as FantasyPlayer[]) : [],
    };
  } catch {
    return null;
  }
}

function setTradeAnalyzerState(state: {
  roster: (FantasyPlayer | null)[];
  slots: string[];
  tradingAway: FantasyPlayer[];
  receiving: FantasyPlayer[];
}): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(TRADE_ANALYZER_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore
  }
}

function isSavedPlayer(p: unknown): p is FantasyPlayer {
  return Boolean(p && typeof p === "object" && "id" in p && "name" in p);
}

/**
 * Put saved players back into the current slot layout. Slot settings may have changed since
 * the save, so match by slot label first, then any empty slot the player is eligible for, then
 * the bench, then a new IL spot. Nobody is dropped or placed in an ineligible slot.
 */
function restoreRoster(
  slots: RosterPosition[],
  roster: (FantasyPlayer | null)[],
  labels: string[] | undefined
): RosterPosition[] {
  const fits = (slot: RosterPosition, p: FantasyPlayer) =>
    !slot.player && getFantasyPositionsForApiPosition(p.position).some((pos) => slot.eligiblePositions.includes(pos));
  const pending: FantasyPlayer[] = [];
  roster.forEach((p, i) => {
    if (!isSavedPlayer(p)) return;
    // Legacy saves (no labels): assume the old default layout lined up index-for-index.
    const label = labels?.[i] ?? slots[i]?.position;
    const target = slots.find((s) => s.position === label && fits(s, p));
    if (target && label !== "IL") target.player = p;
    else pending.push(p);
  });
  for (const p of pending) {
    const target =
      slots.find((s) => s.position !== "BENCH" && s.position !== "UTIL" && s.position !== "IL" && fits(s, p)) ??
      slots.find((s) => s.position === "UTIL" && fits(s, p)) ??
      slots.find((s) => s.position === "BENCH" && fits(s, p));
    if (target) target.player = p;
    else slots.push({ position: "IL", player: p, eligiblePositions: POSITION_ELIGIBLE.IL });
  }
  return slots;
}

export default function TradeAnalyzerPage() {
  const [rosterSlots, setRosterSlots] = useState<RosterPosition[]>(() =>
    buildRosterSlots(DEFAULT_ROSTER_SETTINGS)
  );
  const [tradingAway, setTradingAway] = useState<FantasyPlayer[]>([]);
  const [receiving, setReceiving] = useState<FantasyPlayer[]>([]);
  const [searchingSlotIndex, setSearchingSlotIndex] = useState<number | null>(null);
  const [slotSearchQuery, setSlotSearchQuery] = useState("");
  const [receiveSearchQuery, setReceiveSearchQuery] = useState("");
  const [rankings, setRankings] = useState<RankingRow[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [rankingsLoading, setRankingsLoading] = useState(true);
  const [rankingsError, setRankingsError] = useState<string | null>(null);
  const [analysisRequested, setAnalysisRequested] = useState(false);
  const [llmAnalysis, setLlmAnalysis] = useState<LLMTradeResponse | null>(null);
  const [llmLoading, setLlmLoading] = useState(false);
  const [llmError, setLlmError] = useState<string | null>(null);
  const [showRosterIncompleteToast, setShowRosterIncompleteToast] = useState(false);
  const [showLeagueSettingsConfirmModal, setShowLeagueSettingsConfirmModal] =
    useState(false);
  const [draftSimLoading, setDraftSimLoading] = useState(false);
  const [draftSimError, setDraftSimError] = useState<string | null>(null);
  const [draftSimTeams, setDraftSimTeams] = useState<DraftSimulateTeam[] | null>(null);
  const [draftSimBenchmarks, setDraftSimBenchmarks] = useState<LeagueBenchmarksApi | null>(
    null
  );
  const [draftSimFromCache, setDraftSimFromCache] = useState(false);
  const [teamAnalysis, setTeamAnalysis] = useState<TeamAnalysisResponse | null>(null);
  const [teamAnalysisError, setTeamAnalysisError] = useState<string | null>(null);
  const [tradeTargetsLlm, setTradeTargetsLlm] = useState<TradeTargetsLLMResponse | null>(
    null
  );
  const [pipelineStage, setPipelineStage] = useState<"draft" | "analyze" | "llm" | null>(
    null
  );
  const router = useRouter();
  const hasHydratedRef = useRef(false);
  const skipFirstPersistRef = useRef(true);
  const tradeSummaryRef = useRef<HTMLDivElement>(null);

  // Same filter logic as rankings table: name substring (trim, case-insensitive), optional position and team exact match.
  // When positionAllowList is set (slot search), API positions (G, F, C, G-F, etc.) are mapped to fantasy positions (PG, SG, SF, PF, C).
  const filterPlayersBySearch = useMemo(() => {
    return (
      players: FantasyPlayer[],
      searchQuery: string,
      positionFilter: string,
      teamFilter: string,
      positionAllowList?: string[] // when set, player's API position must map to at least one of these fantasy positions (for slot)
    ): FantasyPlayer[] => {
      return players.filter((player) => {
        if (searchQuery.trim() && !nameMatches(player.name || "", searchQuery)) return false;
        if (positionFilter) {
          if (ALL_FANTASY_POSITIONS.includes(positionFilter)) {
            const playerFantasy = getFantasyPositionsForApiPosition(player.position);
            if (!playerFantasy.includes(positionFilter)) return false;
          } else {
            if ((player.position || "").trim() !== positionFilter) return false;
          }
        }
        if (positionAllowList && positionAllowList.length > 0) {
          const playerFantasyPositions = getFantasyPositionsForApiPosition(player.position);
          const eligible = positionAllowList.some((p) => playerFantasyPositions.includes(p));
          if (!eligible) return false;
        }
        if (teamFilter) {
          if ((player.team || "").trim() !== teamFilter) return false;
        }
        return true;
      });
    };
  }, []);

  // Load roster settings and saved trade state on mount
  useEffect(() => {
    const saved = getLeagueSettings();
    const rs = saved?.rosterSettings && typeof saved.rosterSettings === "object"
      ? { ...DEFAULT_ROSTER_SETTINGS, ...saved.rosterSettings }
      : DEFAULT_ROSTER_SETTINGS;
    const slots = buildRosterSlots(rs);
    const savedTrade = getTradeAnalyzerState();
    if (savedTrade && Array.isArray(savedTrade.roster)) {
      setRosterSlots(restoreRoster(slots, savedTrade.roster, savedTrade.slots));
      setTradingAway(Array.isArray(savedTrade.tradingAway) ? (savedTrade.tradingAway as FantasyPlayer[]) : []);
      setReceiving(Array.isArray(savedTrade.receiving) ? (savedTrade.receiving as FantasyPlayer[]) : []);
    } else {
      setRosterSlots(slots);
    }
    hasHydratedRef.current = true;
  }, []);

  // Persist to localStorage whenever roster, trading away, or receiving changes (after initial load).
  // Skip first run to avoid overwriting saved data with initial state before hydration.
  useEffect(() => {
    if (!hasHydratedRef.current) return;
    if (skipFirstPersistRef.current) {
      skipFirstPersistRef.current = false;
      return;
    }
    setTradeAnalyzerState({
      roster: rosterSlots.map((s) => s.player),
      slots: rosterSlots.map((s) => s.position),
      tradingAway,
      receiving,
    });
  }, [rosterSlots, tradingAway, receiving]);

  // Clear analysis when trade changes (user adds/removes players)
  useEffect(() => {
    setAnalysisRequested(false);
    setLlmAnalysis(null);
    setLlmError(null);
    setLlmLoading(false);
  }, [tradingAway, receiving]);

  useEffect(() => {
    if (!showRosterIncompleteToast) return;
    const t = window.setTimeout(() => setShowRosterIncompleteToast(false), 6500);
    return () => window.clearTimeout(t);
  }, [showRosterIncompleteToast]);

  // Scroll to trade summary when analysis is requested
  useEffect(() => {
    if (analysisRequested && tradeSummaryRef.current) {
      requestAnimationFrame(() => {
        tradeSummaryRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    }
  }, [analysisRequested]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([fetchRankings(), fetchTeams()])
      .then(([rankingsData, teamsData]) => {
        if (!cancelled) {
          setRankings(rankingsData);
          setTeams(teamsData);
        }
      })
      .catch(() => {
        if (!cancelled) setRankingsError("Failed to load players. Is the backend running?");
      })
      .finally(() => {
        if (!cancelled) setRankingsLoading(false);
      });
    return () => { cancelled = true; };
  }, []);

  const tradeValueMap = useMemo(
    () => computeTradeValues(rankings, { useSavedWeights: true }),
    [rankings]
  );

  /** Standard deviation of player values; the unit for "how lopsided is this trade". */
  const valueSpread = useMemo(() => {
    const vals = [...tradeValueMap.values()];
    if (!vals.length) return 1;
    const m = vals.reduce((a, b) => a + b, 0) / vals.length;
    return Math.sqrt(vals.reduce((t, v) => t + (v - m) ** 2, 0) / vals.length) || 1;
  }, [tradeValueMap]);

  const handleContinueAnalyzeTeam = async () => {
    setDraftSimError(null);
    setTeamAnalysisError(null);
    setDraftSimLoading(true);
    setPipelineStage("draft");
    try {
      const settings = getLeagueSettings();
      const numTeams = settings?.teamsInLeague ?? 12;
      if (numTeams < 2 || numTeams > 36) {
        setDraftSimError("Set the number of teams in League Settings (2–36).");
        return;
      }
      // Simulated teams carry the same number of active slots as the user's roster (IL excluded).
      const rosterSize = Math.max(1, rosterSlots.filter((s) => s.position !== "IL").length);
      const minPool = numTeams * rosterSize;
      const players = buildDraftPlayerPoolFromRankings(rankings, tradeValueMap);
      if (players.length < minPool) {
        setDraftSimError(
          `Need at least ${minPool} ranked players in the pool; only ${players.length} available.`
        );
        return;
      }

      const { roster_players, roster_slots: slotsForAnalyze } =
        buildRosterPlayersForTeamAnalysis(rosterSlots, rankings, tradeValueMap);
      if (rosterSlots.some((s) => s.position !== "IL" && s.player == null)) {
        setDraftSimError("Fill every active roster slot before running team analysis.");
        return;
      }

      const fingerprint = buildDraftSimulationFingerprint(
        numTeams,
        rosterSize,
        DEFAULT_DRAFT_POSITION_MINS,
        players
      );

      let benchmarks: LeagueBenchmarksApi;

      const cached = readDraftSimCache();
      if (cached?.fingerprint === fingerprint) {
        benchmarks = cached.benchmarks;
        setDraftSimTeams(cached.teams);
        setDraftSimBenchmarks(benchmarks);
        setDraftSimFromCache(true);
      } else {
        const { teams, benchmarks: bench } = await fetchDraftSimulate({
          num_teams: numTeams,
          roster_size: rosterSize,
          requirements: DEFAULT_DRAFT_POSITION_MINS,
          players,
        });
        writeDraftSimCache({ fingerprint, teams, benchmarks: bench });
        benchmarks = bench;
        setDraftSimTeams(teams);
        setDraftSimBenchmarks(benchmarks);
        setDraftSimFromCache(false);
      }

      if (!benchmarksHaveCategoryDistributions(benchmarks)) {
        clearDraftSimCache();
        setDraftSimTeams(null);
        setDraftSimBenchmarks(null);
        setDraftSimFromCache(false);
        setDraftSimError(
          "Benchmarks were missing category distributions. Try Continue again."
        );
        return;
      }

      setPipelineStage("analyze");
      const pool = buildDraftPlayerPoolFromRankings(rankings, tradeValueMap);
      const player_values = buildPlayerTradeValuesMap(rankings, tradeValueMap);
      const teamAnalysisResult = await fetchTeamAnalyze({
        benchmarks,
        roster_players,
        roster_slots: slotsForAnalyze,
        draft_pool_values: pool.map((p) => p.value),
        total_league_slots: numTeams * rosterSize,
        player_values,
      });
      setTeamAnalysis(teamAnalysisResult);
      setTradeTargetsLlm(null);

      setPipelineStage("llm");
      let llmResult: TradeTargetsLLMResponse | null = null;
      try {
        llmResult = await fetchTradeTargetsLLM(teamAnalysisResult);
        setTradeTargetsLlm(llmResult);
      } catch {
        setTradeTargetsLlm(null);
      }

      saveTeamAnalysisResultsPayload({
        teamAnalysis: teamAnalysisResult,
        llm: llmResult,
        roster: buildRosterSnapshot(rosterSlots, rankings, tradeValueMap),
      });
      router.push("/team-analysis-results");
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Analysis pipeline failed.";
      setDraftSimError(msg);
      setTeamAnalysisError(msg);
      setDraftSimTeams(null);
      setDraftSimBenchmarks(null);
      setTeamAnalysis(null);
      setTradeTargetsLlm(null);
    } finally {
      setDraftSimLoading(false);
      setPipelineStage(null);
      setShowLeagueSettingsConfirmModal(false);
    }
  };

  const tradeTargetsBundleFromAnalysis = teamAnalysis?.trade_targets ?? null;

  const tradeTargetsTopThree = useMemo(
    () =>
      tradeTargetsLlm ? normalizeTopThreeTargets(tradeTargetsLlm.top_three_targets) : [],
    [tradeTargetsLlm]
  );

  useEffect(() => {
    if (!teamAnalysis) return;
    saveTeamAnalysisResultsPayload({
      teamAnalysis,
      llm: tradeTargetsLlm,
      roster: buildRosterSnapshot(rosterSlots, rankings, tradeValueMap),
    });
    // Re-save only when results change; roster/rankings are stable for a given run.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teamAnalysis, tradeTargetsLlm]);

  const allPlayers = useMemo(
    () => rankings.map((row) => rankingRowToFantasyPlayer(row, tradeValueMap)),
    [rankings, tradeValueMap]
  );

  const rosterPlayers = useMemo(
    () => rosterSlots.map((s) => s.player).filter(Boolean) as FantasyPlayer[],
    [rosterSlots]
  );

  const getFilteredPlayersForSlot = (slotIndex: number) => {
    if (searchingSlotIndex !== slotIndex) return [];
    const slot = rosterSlots[slotIndex];
    const filtered = filterPlayersBySearch(
      allPlayers,
      slotSearchQuery,
      "",
      "",
      slot.eligiblePositions
    );
    return filtered.filter((p) => !rosterPlayers.some((r) => r.id === p.id));
  };

  const filteredReceivePlayers = useMemo(() => {
    const filtered = filterPlayersBySearch(allPlayers, receiveSearchQuery, "", "");
    return filtered.filter(
      (p) =>
        !rosterPlayers.some((r) => r.id === p.id) &&
        !receiving.some((r) => r.id === p.id)
    );
  }, [allPlayers, rosterPlayers, receiving, receiveSearchQuery, filterPlayersBySearch]);

  const addPlayerToSlot = (slotIndex: number, player: FantasyPlayer) => {
    setRosterSlots((prev) => {
      const next = [...prev];
      next[slotIndex] = { ...next[slotIndex], player };
      return next;
    });
    setSearchingSlotIndex(null);
    setSlotSearchQuery("");
  };

  const removePlayerFromSlot = (slotIndex: number) => {
    const removed = rosterSlots[slotIndex].player;
    setRosterSlots((prev) => {
      const next = [...prev];
      next[slotIndex] = { ...next[slotIndex], player: null };
      return next;
    });
    if (removed) setTradingAway((t) => t.filter((p) => p.id !== removed.id));
  };

  const openSlotSearch = (slotIndex: number) => {
    setSearchingSlotIndex(slotIndex);
    setSlotSearchQuery("");
  };

  const closeSlotSearch = () => {
    setSearchingSlotIndex(null);
    setSlotSearchQuery("");
  };

  /** Roster click toggles a player in or out of the "You give" side. */
  const addToTradingAway = (player: FantasyPlayer) => {
    setTradingAway((t) =>
      t.some((p) => p.id === player.id) ? t.filter((p) => p.id !== player.id) : [...t, player]
    );
  };

  const removeFromTradingAway = (playerId: string) => {
    setTradingAway((t) => t.filter((p) => p.id !== playerId));
  };

  const addToReceiving = (player: FantasyPlayer) => {
    if (!receiving.some((p) => p.id === player.id)) {
      setReceiving([...receiving, player]);
      setReceiveSearchQuery("");
    }
  };

  const removeFromReceiving = (playerId: string) => {
    setReceiving((r) => r.filter((p) => p.id !== playerId));
  };

  const resetTrade = () => {
    setTradingAway([]);
    setReceiving([]);
    setAnalysisRequested(false);
  };

  const clearAll = () => {
    const saved = getLeagueSettings();
    const rs = saved?.rosterSettings && typeof saved.rosterSettings === "object"
      ? { ...DEFAULT_ROSTER_SETTINGS, ...saved.rosterSettings }
      : DEFAULT_ROSTER_SETTINGS;
    setRosterSlots(buildRosterSlots(rs));
    setTradingAway([]);
    setReceiving([]);
    setSlotSearchQuery("");
    setReceiveSearchQuery("");
    setSearchingSlotIndex(null);
    setTradeAnalyzerState({
      roster: [],
      slots: [],
      tradingAway: [],
      receiving: [],
    });
  };

  const addIlSpot = () => {
    setRosterSlots((prev) => [
      ...prev,
      { position: "IL", player: null, eligiblePositions: ["PG", "SG", "SF", "PF", "C"] },
    ]);
  };

  const removeIlSpot = (slotIndex: number) => {
    const slot = rosterSlots[slotIndex];
    if (slot.position !== "IL") return;
    const hadPlayer = slot.player;
    setRosterSlots((prev) => prev.filter((_, i) => i !== slotIndex));
    if (searchingSlotIndex === slotIndex) {
      setSearchingSlotIndex(null);
      setSlotSearchQuery("");
    } else if (searchingSlotIndex != null && searchingSlotIndex > slotIndex) {
      setSearchingSlotIndex(searchingSlotIndex - 1);
    }
    if (hadPlayer) setTradingAway((t) => t.filter((p) => p.id !== hadPlayer.id));
  };

  const getPositionLabel = (slot: RosterPosition) => {
    if (slot.position === "BENCH") return "BN";
    return slot.position;
  };

  const filledCount = rosterSlots.filter((s) => s.player != null).length;
  // IL spots are optional; only active slots must be filled.
  const rosterComplete = rosterSlots.every((s) => s.position === "IL" || s.player != null);
  const activeSlots = rosterSlots.filter((s) => s.position !== "IL").length;
  const activeFilled = rosterSlots.filter((s) => s.position !== "IL" && s.player != null).length;

  /** Stored players can carry stale values (weights change); always show current ones. */
  const withFreshValue = (p: FantasyPlayer): FantasyPlayer => {
    const v = tradeValueMap.get(parseInt(p.id, 10));
    return v != null ? { ...p, tradeValue: Math.round(v * 100) / 100 } : p;
  };
  const giving = tradingAway.map(withFreshValue);
  const getting = receiving.map(withFreshValue);
  const giveValue = giving.reduce((s, p) => s + (p.tradeValue ?? 0), 0);
  const getValue = getting.reduce((s, p) => s + (p.tradeValue ?? 0), 0);
  const canEvaluate = giving.length > 0 && getting.length > 0;
  const tradingIds = new Set(tradingAway.map((p) => p.id));

  const runTradeAnalysis = async () => {
    setAnalysisRequested(true);
    setLlmLoading(true);
    setLlmError(null);
    setLlmAnalysis(null);
    const leagueSettings = getLeagueSettings();
    const tradeContext = buildTradeContextForLLM(giving, getting, rankings, {
      useSavedWeights: true,
      rosterSlots: rosterSlots.map((s) => ({ position: s.position, player: s.player })),
      leagueSettings,
    });
    try {
      const data = await fetchTradeAnalysis(tradeContext as unknown as Record<string, unknown>);
      if (!isLLMTradeResponse(data)) {
        setLlmError("Invalid analysis response from server.");
        return;
      }
      setLlmAnalysis(data);
    } catch (e) {
      setLlmError(e instanceof Error ? e.message : "Analysis failed");
    } finally {
      setLlmLoading(false);
    }
  };

  const startTeamAnalysis = () => {
    if (!rosterComplete) {
      setShowRosterIncompleteToast(true);
      document.getElementById("current-roster")?.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    setShowLeagueSettingsConfirmModal(true);
  };

  const leagueSummary = (() => {
    if (!showLeagueSettingsConfirmModal) return null;
    const s = getLeagueSettings();
    return [
      ["Format", s?.leagueFormat === "category" ? `Categories (${s?.categoryFormat === "roto" ? "Roto" : "H2H"})` : "Points"],
      ["Teams", String(s?.teamsInLeague ?? 12)],
      ["Roster", `${rosterSlots.filter((r) => r.position !== "IL").length} slots`],
    ] as const;
  })();

  const PIPELINE_STEPS = [
    { key: "draft", label: "Simulating a league draft", hint: "Builds benchmark rosters from the player pool" },
    { key: "analyze", label: "Comparing your roster", hint: "Category percentiles against the simulated league" },
    { key: "llm", label: "Writing recommendations", hint: "Strengths, weaknesses, and trade targets" },
  ] as const;
  const stageIndex = PIPELINE_STEPS.findIndex((s) => s.key === pipelineStage);

  return (
    <div className="pb-24">
      {showRosterIncompleteToast && (
        <div className="fixed left-1/2 top-16 z-[150] w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 animate-slide-up">
          <Notice tone="warn" onDismiss={() => setShowRosterIncompleteToast(false)} className="bg-raised shadow-xl">
            Fill every active roster slot before analyzing your team ({activeFilled}/{activeSlots} filled; IL spots are optional).
          </Notice>
        </div>
      )}

      <Modal
        open={showLeagueSettingsConfirmModal}
        onClose={() => setShowLeagueSettingsConfirmModal(false)}
        labelledBy="league-settings-confirm-title"
        dismissible={!draftSimLoading}
      >
        {draftSimLoading ? (
          <div className="p-5" aria-busy="true">
            <h2 id="league-settings-confirm-title" className="text-[15px] font-semibold text-ink">
              Analyzing your team
            </h2>
            <p className="mt-1 text-xs text-ink-faint">This usually takes 10–30 seconds.</p>
            <ol className="mt-5 space-y-3">
              {PIPELINE_STEPS.map((step, i) => {
                const state = i < stageIndex ? "done" : i === stageIndex ? "active" : "pending";
                return (
                  <li key={step.key} className="flex items-start gap-3">
                    <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center">
                      {state === "done" && <Check className="h-3.5 w-3.5 text-win-text" />}
                      {state === "active" && <Spinner />}
                      {state === "pending" && <span className="h-1.5 w-1.5 rounded-full bg-ink-ghost" />}
                    </span>
                    <span>
                      <span className={cx("block text-[13px]", state === "pending" ? "text-ink-faint" : "text-ink")}>
                        {step.label}
                      </span>
                      <span className="block text-xs text-ink-ghost">{step.hint}</span>
                    </span>
                  </li>
                );
              })}
            </ol>
          </div>
        ) : (
          <>
            <div className="p-5">
              <h2 id="league-settings-confirm-title" className="text-[15px] font-semibold text-ink">
                Confirm league settings
              </h2>
              <p className="mt-1 text-[13px] leading-relaxed text-ink-muted">
                The analysis benchmarks your roster against a simulated league built from these settings.
              </p>
              <dl className="mt-4 divide-y divide-line rounded border border-line">
                {leagueSummary?.map(([k, v]) => (
                  <div key={k} className="flex items-center justify-between px-3 py-2 text-[13px]">
                    <dt className="text-ink-faint">{k}</dt>
                    <dd className="text-ink">{v}</dd>
                  </div>
                ))}
              </dl>
            </div>
            <div className="flex items-center justify-end gap-2 border-t border-line bg-canvas/50 px-5 py-3">
              <Link
                href="/league-settings"
                className={buttonClass("ghost")}
                onClick={() => setShowLeagueSettingsConfirmModal(false)}
              >
                Edit settings
              </Link>
              <Button variant="primary" disabled={rankingsLoading} onClick={() => void handleContinueAnalyzeTeam()}>
                Run analysis
              </Button>
            </div>
          </>
        )}
      </Modal>

      <Container className="pt-8">
        <PageHeader
          title="Trade Analyzer"
          description="Enter your roster, then choose who you give and who you get. Values are weighted to your league settings."
          actions={
            <Button onClick={startTeamAnalysis} title="Benchmark your full roster against a simulated league">
              <BarChart3 className="h-4 w-4 text-ink-faint" />
              Analyze my team
            </Button>
          }
        />

        {(rankingsError || draftSimError) && (
          <div className="mt-4 space-y-2">
            {rankingsError && <Notice tone="error">{rankingsError}</Notice>}
            {draftSimError && <Notice tone="error">{draftSimError}</Notice>}
          </div>
        )}

        {draftSimTeams && draftSimTeams.length > 0 && !draftSimLoading && (
          <details id="draft-simulation" className="panel group mt-4 scroll-mt-16">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3">
              <span className="text-[13px] font-medium text-ink">
                Simulation output
                <span className="ml-2 font-normal text-ink-faint">
                  {draftSimTeams.length} teams × {draftSimTeams[0]?.roster.length ?? 12} players
                  {draftSimFromCache && " · cached"}
                </span>
              </span>
              <ChevronDown className="h-4 w-4 text-ink-faint transition-transform group-open:rotate-180" />
            </summary>
            <div className="space-y-4 border-t border-line px-4 py-4 text-[13px] text-ink-muted">
              {draftSimBenchmarks && (
                <p>
                  <span className="label mr-2">League value</span>
                  avg <span className="num text-ink">{draftSimBenchmarks.overall.average_score.toFixed(1)}</span> · median{" "}
                  <span className="num text-ink">{draftSimBenchmarks.overall.median_score.toFixed(1)}</span> · range{" "}
                  <span className="num text-ink">
                    {draftSimBenchmarks.overall.min_score.toFixed(1)}–{draftSimBenchmarks.overall.max_score.toFixed(1)}
                  </span>
                </p>
              )}
              {teamAnalysisError && <Notice tone="error">{teamAnalysisError}</Notice>}
              {teamAnalysis && (
                <div>
                  <p className="text-ink">
                    Overall percentile{" "}
                    <span className="num">{teamAnalysis.league_comparison.overall.percentile_estimate.toFixed(0)}</span>
                  </p>
                  <ul className="mt-1 list-inside list-disc text-xs text-ink-faint">
                    {teamAnalysis.flags.map((f) => (
                      <li key={f}>{f}</li>
                    ))}
                  </ul>
                </div>
              )}
              {tradeTargetsBundleFromAnalysis && (
                <div className="text-xs">
                  <p className="label mb-1">Candidate targets</p>
                  <p className="text-ink-faint">
                    Needs {tradeTargetsBundleFromAnalysis.needs.join(", ") || "—"} · protect{" "}
                    {tradeTargetsBundleFromAnalysis.avoid_hurting.join(", ") || "—"} · chips{" "}
                    {tradeTargetsBundleFromAnalysis.trade_assets.join(", ") || "—"}
                  </p>
                  <ul className="mt-2 max-h-40 space-y-0.5 overflow-y-auto">
                    {tradeTargetsBundleFromAnalysis.curated_for_llm.slice(0, 12).map((c) => (
                      <li key={c.player_id}>
                        <span className="text-ink">{c.name}</span>
                        <span className="ml-2 text-ink-ghost">
                          {c.position} {c.team} · fit <span className="num">{c.fit_score.toFixed(2)}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {tradeTargetsLlm && (
                <div className="space-y-2">
                  <p className="text-ink">{tradeTargetsLlm.team_identity}</p>
                  <p>{tradeTargetsLlm.narrative_summary}</p>
                  {tradeTargetsTopThree.length > 0 && (
                    <ol className="list-inside list-decimal space-y-1 text-xs">
                      {tradeTargetsTopThree.map((t) => (
                        <li key={`${t.rank}-${t.name}`}>
                          <span className="text-ink">{t.name}</span> — {t.why_fit}
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
              )}
              <ul className="max-h-72 space-y-2 overflow-y-auto text-xs">
                {draftSimTeams.map((t) => (
                  <li key={t.id} className="border-t border-line pt-2">
                    <span className="text-ink">Team {t.id + 1}</span>
                    <span className="ml-2 text-ink-ghost">
                      {Object.entries(t.position_counts)
                        .map(([k, v]) => `${k} ${v}`)
                        .join(" · ")}
                    </span>
                    <div className="mt-0.5 text-ink-faint">{t.roster.map((p) => p.name).join(", ")}</div>
                  </li>
                ))}
              </ul>
            </div>
          </details>
        )}

        <div className="mt-6 grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(320px,380px)_1fr]">
          {/* Roster */}
          <section id="current-roster" className="panel scroll-mt-16 lg:sticky lg:top-16">
            <PanelHeader
              title="Your roster"
              meta={
                <span className="num">
                  {filledCount}/{rosterSlots.length}
                </span>
              }
              actions={
                <>
                  <Link href="/league-settings" className={buttonClass("ghost", "sm")}>
                    Edit slots
                  </Link>
                  <Button variant="ghost" size="sm" onClick={clearAll} disabled={filledCount === 0 && tradingAway.length === 0 && receiving.length === 0}>
                    Clear
                  </Button>
                </>
              }
            />

            {rankingsLoading ? (
              <div className="divide-y divide-line">
                {Array.from({ length: 10 }).map((_, i) => (
                  <div key={i} className="flex items-center gap-3 px-4 py-[11px]">
                    <div className="h-3 w-6 animate-pulse rounded-sm bg-raised" />
                    <div className="h-3 animate-pulse rounded-sm bg-raised" style={{ width: `${55 - (i % 4) * 8}%` }} />
                  </div>
                ))}
              </div>
            ) : (
              <>
                {filledCount > 0 && (
                  <p className="border-b border-line px-4 py-2 text-xs text-ink-faint">
                    Click a player to add them to the trade.
                  </p>
                )}
                <ul className="divide-y divide-line">
                  {rosterSlots.map((slot, index) => {
                    const p = slot.player;
                    const inTrade = p ? tradingIds.has(p.id) : false;
                    const searching = !p && searchingSlotIndex === index;
                    return (
                      <li key={`${slot.position}-${index}`} className={cx("relative", inTrade && "bg-accent-soft")}>
                        <div className="flex min-h-[40px] items-center gap-3 pl-4 pr-2">
                          <span
                            className={cx(
                              "num w-9 shrink-0 text-2xs font-medium",
                              slot.position === "IL" ? "text-loss-text/80" : "text-ink-ghost"
                            )}
                          >
                            {getPositionLabel(slot)}
                          </span>

                          {p ? (
                            <>
                              <button
                                type="button"
                                onClick={() => addToTradingAway(p)}
                                aria-pressed={inTrade}
                                className="flex min-w-0 flex-1 items-baseline gap-2 py-2 text-left"
                                title={inTrade ? "Remove from trade" : "Add to trade"}
                              >
                                <span className={cx("truncate text-[13px]", inTrade ? "font-medium text-ink" : "text-ink")}>
                                  {p.name}
                                </span>
                                <span className="shrink-0 text-xs text-ink-ghost">{p.team}</span>
                              </button>
                              {inTrade && <span className="label shrink-0 text-accent-text">Trading</span>}
                              <button
                                type="button"
                                onClick={() => removePlayerFromSlot(index)}
                                className="shrink-0 rounded p-1 text-ink-ghost transition-colors hover:bg-white/[0.06] hover:text-ink"
                                aria-label={`Remove ${p.name} from roster`}
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </>
                          ) : searching ? (
                            <div className="min-w-0 flex-1 py-1.5">
                              <PlayerSearch
                                size="sm"
                                autoFocus
                                players={getFilteredPlayersForSlot(index)}
                                query={slotSearchQuery}
                                onQueryChange={setSlotSearchQuery}
                                onSelect={(pl) => addPlayerToSlot(index, pl)}
                                onCancel={closeSlotSearch}
                                placeholder={`Search ${slot.eligiblePositions.length === 5 ? "any position" : slot.eligiblePositions.join(" / ")}`}
                              />
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => openSlotSearch(index)}
                              className="flex flex-1 items-center gap-1.5 py-2 text-left text-xs text-ink-ghost transition-colors hover:text-ink-muted"
                            >
                              <Plus className="h-3.5 w-3.5" />
                              Add player
                            </button>
                          )}

                          {slot.position === "IL" && !searching && (
                            <button
                              type="button"
                              onClick={() => removeIlSpot(index)}
                              className="shrink-0 rounded px-1.5 py-1 text-2xs text-ink-ghost hover:bg-white/[0.06] hover:text-ink"
                              aria-label="Remove IL slot"
                            >
                              Remove slot
                            </button>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
                <div className="border-t border-line p-1.5">
                  <button
                    type="button"
                    onClick={addIlSpot}
                    className="flex w-full items-center justify-center gap-1.5 rounded py-1.5 text-xs text-ink-faint transition-colors hover:bg-white/[0.04] hover:text-ink"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add IL slot
                  </button>
                </div>
              </>
            )}
          </section>

          {/* Trade builder */}
          <section className="panel">
            <PanelHeader
              title="Trade"
              meta={canEvaluate ? `${giving.length} for ${getting.length}` : undefined}
              actions={
                (giving.length > 0 || getting.length > 0) && (
                  <Button variant="ghost" size="sm" onClick={resetTrade}>
                    <RotateCcw className="h-3.5 w-3.5" />
                    Reset
                  </Button>
                )
              }
            />

            <div className="grid grid-cols-1 md:grid-cols-2 md:divide-x md:divide-line">
              {/* Give */}
              <div className="flex flex-col md:min-h-[260px]">
                <div className="flex items-center justify-between px-4 pb-2 pt-3">
                  <span className="label">You give</span>
                  <span className="num text-xs text-ink-faint">{giveValue.toFixed(2)}</span>
                </div>
                {giving.length === 0 ? (
                  <EmptyState title="No players selected">
                    Pick players from your roster on the left.
                  </EmptyState>
                ) : (
                  <div className="divide-y divide-line border-y border-line">
                    {giving.map((player) => (
                      <PlayerCard key={player.id} player={player} onRemove={() => removeFromTradingAway(player.id)} showTradeValue />
                    ))}
                  </div>
                )}
              </div>

              {/* Get */}
              <div className="flex flex-col md:min-h-[260px] border-t border-line md:border-t-0">
                <div className="flex items-center justify-between px-4 pb-2 pt-3">
                  <span className="label">You get</span>
                  <span className="num text-xs text-ink-faint">{getValue.toFixed(2)}</span>
                </div>
                <div className="px-4 pb-3">
                  <PlayerSearch
                    players={filteredReceivePlayers}
                    query={receiveSearchQuery}
                    onQueryChange={setReceiveSearchQuery}
                    onSelect={addToReceiving}
                    placeholder={rankingsLoading ? "Loading players…" : "Search any player to receive"}
                    disabled={rankingsLoading}
                    limit={10}
                  />
                </div>
                {getting.length === 0 ? (
                  <EmptyState title="Nobody added yet">Search for the players the other manager is offering.</EmptyState>
                ) : (
                  <div className="divide-y divide-line border-y border-line">
                    {getting.map((player) => (
                      <PlayerCard key={player.id} player={player} onRemove={() => removeFromReceiving(player.id)} showTradeValue />
                    ))}
                  </div>
                )}
              </div>
            </div>

            <TradeBalance give={giveValue} get={getValue} active={canEvaluate} scale={valueSpread} />

            <div className="flex flex-col-reverse items-stretch gap-3 border-t border-line px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-ink-faint">
                {canEvaluate
                  ? "Evaluation includes category impact and a written verdict."
                  : "Add at least one player to each side to evaluate."}
              </p>
              <Button variant="primary" disabled={!canEvaluate || llmLoading} onClick={() => void runTradeAnalysis()}>
                {llmLoading && <Spinner className="border-accent-ink/30 border-t-accent-ink" />}
                {llmLoading ? "Evaluating…" : "Evaluate trade"}
              </Button>
            </div>
          </section>
        </div>

        {analysisRequested && (
          <div ref={tradeSummaryRef} className="scroll-mt-16">
            <TradeEvaluation
              tradingAway={giving}
              receiving={getting}
              rankings={rankings}
              rosterSlots={rosterSlots.map((s) => ({ position: s.position, player: s.player }))}
              llmResponse={llmAnalysis}
              llmLoading={llmLoading}
              llmError={llmError}
              onRetry={() => void runTradeAnalysis()}
            />
          </div>
        )}
      </Container>
    </div>
  );
}

/** Value balance meter: fills from the center toward whichever side comes out ahead. */
function TradeBalance({ give, get, active, scale }: { give: number; get: number; active: boolean; scale: number }) {
  const delta = get - give;
  // Judged against the spread of player values (values can be negative, so ratios mislead):
  // under a quarter of a standard deviation reads as even; two deviations fills the bar.
  const unit = scale > 0 ? scale : 1;
  const fair = !active || Math.abs(delta) < 0.25 * unit;
  const pct = Math.min(1, Math.abs(delta) / (2 * unit)) * 50;
  const label = !active
    ? "Balance"
    : fair
      ? "Roughly even"
      : delta > 0
        ? "You win on value"
        : "You give up value";

  return (
    <div className="border-t border-line px-4 py-4">
      <div className="mb-2 flex items-baseline justify-between">
        <span className={cx("text-[13px]", !active ? "text-ink-faint" : fair ? "text-even-text" : delta > 0 ? "text-win-text" : "text-loss-text")}>
          {label}
        </span>
        {active && <Delta value={delta} digits={2} className="text-[13px]" />}
      </div>
      <div className="relative h-1.5 rounded-full bg-raised">
        <span className="absolute left-1/2 top-1/2 h-3 w-px -translate-y-1/2 bg-ink-ghost" aria-hidden />
        {active && pct > 0 && (
          <span
            className={cx(
              "absolute top-0 h-full transition-all duration-300",
              fair ? "bg-even" : delta > 0 ? "bg-win" : "bg-loss",
              delta > 0 ? "left-1/2 rounded-r-full" : "right-1/2 rounded-l-full"
            )}
            style={{ width: `${Math.max(pct, 1.5)}%` }}
          />
        )}
      </div>
      <div className="mt-1.5 flex justify-between text-2xs text-ink-ghost">
        <span>Favors them</span>
        <span>Favors you</span>
      </div>
    </div>
  );
}
