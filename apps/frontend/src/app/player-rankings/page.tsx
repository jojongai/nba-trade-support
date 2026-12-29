"use client";

import { useState, useEffect, useMemo, useRef, type ReactNode } from "react";
import { Search, ArrowDown, ArrowUp, ChevronLeft, ChevronRight } from "lucide-react";
import { fetchRankings, fetchTeams, rankingsSeasonLabel, type RankingRow, type Team } from "@/lib/api";
import { computeRankingValueScores, hasSavedLeagueValueSettings } from "@/lib/trade-value";
import { nameMatches } from "@/lib/search";
import { ThemedSelect } from "@/components/ThemedSelect";
import { Button, Container, PageHeader, Segmented, cx } from "@/components/ui";

export default function PlayerRankingsPage() {
  const [rankings, setRankings] = useState<RankingRow[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [positionFilter, setPositionFilter] = useState<string>("");
  const [teamFilter, setTeamFilter] = useState<string>("");
  const [currentPage, setCurrentPage] = useState(1);
  const [rankingFormat, setRankingFormat] = useState<"general" | "saved">("general");
  // Read after mount: league settings live in localStorage.
  const [hasLeagueValues, setHasLeagueValues] = useState(false);
  useEffect(() => setHasLeagueValues(hasSavedLeagueValueSettings()), []);
  const [usePerGameStats, setUsePerGameStats] = useState(true);
  const [sortColumn, setSortColumn] = useState<string | null>(null);
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("desc");

  const PAGE_SIZE = 50;

  const handleSort = (columnId: string) => {
    if (sortColumn === columnId) {
      setSortDirection((d) => (d === "desc" ? "asc" : "desc"));
    } else {
      setSortColumn(columnId);
      setSortDirection("desc");
    }
  };

  const SortArrow = ({ columnId }: { columnId: string }) => {
    const active = sortColumn === columnId || (sortColumn == null && columnId === "value");
    if (!active) return null;
    const dir = sortColumn == null ? "desc" : sortDirection;
    const Icon = dir === "desc" ? ArrowDown : ArrowUp;
    return <Icon className="h-3 w-3 shrink-0 text-accent-text" aria-hidden />;
  };

  useEffect(() => {
    let cancelled = false;
    Promise.all([fetchRankings(), fetchTeams()])
      .then(([rankingsData, teamsData]) => {
        if (!cancelled) {
          setRankings(rankingsData);
          setTeams(teamsData);
        }
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : "Failed to load");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const positions = useMemo(() => {
    const set = new Set<string>();
    rankings.forEach((r) => {
      const p = r.position?.trim();
      if (p && p !== "—") set.add(p);
    });
    return Array.from(set).sort();
  }, [rankings]);

  const filteredRankings = useMemo(() => {
    return rankings.filter((row) => {
      if (searchQuery.trim() && !nameMatches(row.full_name || "", searchQuery)) return false;
      if (positionFilter) {
        if ((row.position || "").trim() !== positionFilter) return false;
      }
      if (teamFilter) {
        if ((row.team_abbreviation || "").trim() !== teamFilter) return false;
      }
      return true;
    });
  }, [rankings, searchQuery, positionFilter, teamFilter]);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, positionFilter, teamFilter, sortColumn, sortDirection]);

  const display = (v: number | string | undefined) =>
    v === undefined || v === "" ? "—" : String(v);
  const displayPct = (v: number | undefined) =>
    v === undefined || v === 0 ? "—" : `${(v * 100).toFixed(1)}%`;
  const displayNum = (v: number | undefined) =>
    v === undefined || v === 0 ? "—" : String(v);
  const displayStat = (value: number | undefined, perGame: boolean) =>
    value === undefined ? "—" : perGame ? (value).toFixed(1) : String(value);

  const getStatValue = (row: RankingRow, key: keyof Pick<RankingRow, "FG3M" | "PTS" | "REB" | "AST" | "STL" | "BLK" | "TOV">) => {
    const v = row[key] ?? 0;
    const gp = row.GP || 1;
    return usePerGameStats ? (Number(v) / gp) : Number(v);
  };

  type StatKey = "FG3M" | "PTS" | "REB" | "AST" | "STL" | "BLK" | "TOV";
  type PctKey = "FG_PCT" | "FT_PCT";
  const STAT_KEYS: StatKey[] = ["FG3M", "PTS", "REB", "AST", "STL", "BLK", "TOV"];
  const NEGATIVE_STAT = new Set<StatKey>(["TOV"]);

  const sortedValuesByStat = useMemo(() => {
    const out: Record<StatKey | PctKey, number[]> = {} as Record<StatKey | PctKey, number[]>;
    for (const key of STAT_KEYS) {
      // Players with no games this season would skew every percentile, so they're left out.
      const values = rankings
        .filter((r) => (r.GP ?? 0) > 0)
        .map((r) => {
          const v = r[key] ?? 0;
          const gp = r.GP || 1;
          return usePerGameStats ? Number(v) / gp : Number(v);
        })
        .filter((v) => v != null && !Number.isNaN(v));
      out[key] = [...values].sort((a, b) => a - b);
    }
    for (const key of ["FG_PCT", "FT_PCT"] as PctKey[]) {
      const attKey = key === "FG_PCT" ? "FGA" : "FTA";
      const values = rankings
        .filter((r) => (r[attKey] ?? 0) > 0)
        .map((r) => r[key] as number | undefined)
        .filter((v): v is number => v != null && !Number.isNaN(v));
      out[key] = [...values].sort((a, b) => a - b);
    }
    return out;
  }, [rankings, usePerGameStats]);

  const getPercentile = (value: number, sorted: number[], isNegative: boolean): number => {
    if (sorted.length <= 1) return 0.5;
    // Mid-rank for ties: share of players below, plus half of those tied.
    let below = 0;
    let equal = 0;
    for (const x of sorted) {
      if (x < value) below++;
      else if (x === value) equal++;
    }
    const p = (below + equal / 2) / sorted.length;
    return isNegative ? 1 - p : p;
  };

  /** Heat tint on the cell background; text stays neutral so numbers remain readable. */
  const getPercentileColorClass = (percentile: number): string => {
    if (percentile >= 0.95) return "bg-win/[0.14] text-ink";
    if (percentile >= 0.85) return "bg-win/[0.07] text-ink";
    if (percentile <= 0.1) return "bg-loss/[0.12] text-ink-muted";
    if (percentile <= 0.25) return "bg-loss/[0.06] text-ink-muted";
    return "text-ink-muted";
  };

  const getStatCellClass = (row: RankingRow, key: StatKey): string => {
    const value = getStatValue(row, key);
    const sorted = sortedValuesByStat[key];
    if (!sorted?.length || !(row.GP && row.GP > 0)) return "text-ink-muted";
    const p = getPercentile(value, sorted, NEGATIVE_STAT.has(key));
    return getPercentileColorClass(p);
  };

  const getPctCellClass = (row: RankingRow, key: PctKey): string => {
    const value = Number(row[key]);
    const sorted = sortedValuesByStat[key];
    const attempts = key === "FG_PCT" ? row.FGA : row.FTA;
    if (!sorted?.length || !attempts || Number.isNaN(value)) return "text-ink-muted";
    const p = getPercentile(value, sorted, false);
    return getPercentileColorClass(p);
  };

  const valueScoreByPlayerId = useMemo(
    () => computeRankingValueScores(rankings, rankingFormat),
    [rankings, rankingFormat]
  );

  const getValueScore = (playerId: number): number | undefined => valueScoreByPlayerId.get(playerId);

  /** Fixed rank (1-based) by value score over the full list; unchanged by filters. */
  const rankByPlayerId = useMemo(() => {
    const sorted = [...rankings].sort((a, b) => {
      const va = getValueScore(a.player_id) ?? -Infinity;
      const vb = getValueScore(b.player_id) ?? -Infinity;
      return vb - va;
    });
    const map = new Map<number, number>();
    sorted.forEach((row, i) => map.set(row.player_id, i + 1));
    return map;
  }, [rankings, valueScoreByPlayerId]);

  const getSortValue = (row: RankingRow, columnId: string): number | string => {
    const gp = row.GP || 1;
    switch (columnId) {
      case "rank":
      case "value":
        return getValueScore(row.player_id) ?? -Infinity;
      case "player":
        return (row.full_name ?? "").toLowerCase();
      case "team":
        return (row.team_abbreviation ?? "").toLowerCase();
      case "position":
        return (row.position ?? "").toLowerCase();
      case "GP":
        return Number(row.GP) ?? 0;
      case "MPG":
        return Number(row.MPG) ?? 0;
      case "FG_PCT":
        return Number(row.FG_PCT) ?? 0;
      case "FT_PCT":
        return Number(row.FT_PCT) ?? 0;
      case "FG3M":
      case "PTS":
      case "REB":
      case "AST":
      case "STL":
      case "BLK":
      case "TOV": {
        const v = row[columnId as keyof RankingRow] ?? 0;
        return usePerGameStats ? Number(v) / gp : Number(v);
      }
      default:
        return 0;
    }
  };

  const rankingsSortedByValue = useMemo(() => {
    return [...filteredRankings].sort((a, b) => {
      const va = getValueScore(a.player_id) ?? -Infinity;
      const vb = getValueScore(b.player_id) ?? -Infinity;
      return vb - va;
    });
  }, [filteredRankings, valueScoreByPlayerId]);

  const rankingsSorted = useMemo(() => {
    if (!sortColumn) return rankingsSortedByValue;
    return [...filteredRankings].sort((a, b) => {
      const va = getSortValue(a, sortColumn);
      const vb = getSortValue(b, sortColumn);
      const isNum = typeof va === "number" && typeof vb === "number";
      let cmp: number;
      if (isNum) cmp = (va as number) - (vb as number);
      else cmp = String(va).localeCompare(String(vb));
      return sortDirection === "desc" ? -cmp : cmp;
    });
  }, [filteredRankings, rankingsSortedByValue, sortColumn, sortDirection, usePerGameStats]);

  const totalPages = Math.max(1, Math.ceil(rankingsSorted.length / PAGE_SIZE));
  const paginatedRankings = useMemo(() => {
    const start = (currentPage - 1) * PAGE_SIZE;
    return rankingsSorted.slice(start, start + PAGE_SIZE);
  }, [rankingsSorted, currentPage]);

  const season = rankingsSeasonLabel(rankings);
  const scrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [currentPage]);
  const filtersActive = Boolean(searchQuery || positionFilter || teamFilter);

  type Col = {
    id: string;
    label: string;
    title: string;
    align: "left" | "right";
    width?: string;
    cell: (row: RankingRow) => { content: ReactNode; className?: string };
  };

  const statCol = (id: StatKey, label: string, title: string): Col => ({
    id,
    label,
    title: `${title}${usePerGameStats ? " per game" : " (season total)"}`,
    align: "right",
    cell: (row) => ({
      content: displayStat(getStatValue(row, id), usePerGameStats),
      className: cx("num", getStatCellClass(row, id)),
    }),
  });

  const COLUMNS: Col[] = [
    {
      id: "team",
      label: "Team",
      title: "Team",
      align: "left",
      width: "w-14",
      cell: (row) => ({ content: display(row.team_abbreviation), className: "text-ink-faint" }),
    },
    {
      id: "position",
      label: "Pos",
      title: "Position",
      align: "left",
      width: "w-14",
      cell: (row) => ({ content: display(row.position), className: "text-ink-faint" }),
    },
    { id: "GP", label: "GP", title: "Games played", align: "right", cell: (row) => ({ content: displayNum(row.GP), className: "num text-ink-faint" }) },
    { id: "MPG", label: "MIN", title: "Minutes per game", align: "right", cell: (row) => ({ content: row.MPG ? row.MPG.toFixed(1) : "—", className: "num text-ink-faint" }) },
    {
      id: "FG_PCT",
      label: "FG%",
      title: "Field goal percentage",
      align: "right",
      cell: (row) => ({ content: displayPct(row.FG_PCT), className: cx("num", getPctCellClass(row, "FG_PCT")) }),
    },
    {
      id: "FT_PCT",
      label: "FT%",
      title: "Free throw percentage",
      align: "right",
      cell: (row) => ({ content: displayPct(row.FT_PCT), className: cx("num", getPctCellClass(row, "FT_PCT")) }),
    },
    statCol("FG3M", "3PM", "Threes made"),
    statCol("PTS", "PTS", "Points"),
    statCol("REB", "REB", "Rebounds"),
    statCol("AST", "AST", "Assists"),
    statCol("STL", "STL", "Steals"),
    statCol("BLK", "BLK", "Blocks"),
    statCol("TOV", "TOV", "Turnovers (lower is better)"),
    {
      id: "value",
      label: "Value",
      title: "Trade value score",
      align: "right",
      cell: (row) => {
        const v = getValueScore(row.player_id);
        return { content: v != null ? v.toFixed(2) : "—", className: "num font-medium text-ink" };
      },
    },
  ];

  const colSpan = COLUMNS.length + 2;
  const firstIdx = (currentPage - 1) * PAGE_SIZE + 1;
  const lastIdx = Math.min(currentPage * PAGE_SIZE, rankingsSorted.length);

  const HeaderButton = ({ id, label, title, align }: { id: string; label: string; title: string; align: "left" | "right" }) => (
    <button
      type="button"
      onClick={() => handleSort(id)}
      title={title}
      className={cx(
        "label inline-flex w-full items-center gap-1 transition-colors hover:text-ink",
        align === "right" ? "justify-end" : "justify-start",
        (sortColumn === id || (sortColumn == null && id === "value")) && "text-ink"
      )}
    >
      {align === "right" && <SortArrow columnId={id} />}
      {label}
      {align === "left" && <SortArrow columnId={id} />}
    </button>
  );

  return (
    <Container className="pb-16 pt-8">
      <PageHeader
        title="Player Rankings"
        description={
          <>
            {season ? `${season} season. ` : ""}Shaded cells mark the top and bottom of the league in each
            category. Value combines all categories into one score.
          </>
        }
        actions={
          <div className="flex items-center gap-2">
            <span className="text-xs text-ink-faint">Value from</span>
            <Segmented
              ariaLabel="Value score basis"
              value={rankingFormat}
              onChange={setRankingFormat}
              options={[
                { value: "general", label: "Standard 9-cat" },
                {
                  value: "saved",
                  label: "My league",
                  disabled: !hasLeagueValues,
                  title: hasLeagueValues ? undefined : "Save your league settings first",
                },
              ]}
            />
          </div>
        }
      />

      <div className="flex flex-wrap items-center gap-2 py-4">
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-ghost" aria-hidden />
          <input
            type="text"
            placeholder="Search players"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="input pl-9"
            aria-label="Search players"
          />
        </div>
        <ThemedSelect
          className="w-[calc(50%-4px)] sm:w-36"
          ariaLabel="Filter by position"
          value={positionFilter}
          onChange={setPositionFilter}
          placeholder="All positions"
          options={[{ value: "", label: "All positions" }, ...positions.map((pos) => ({ value: pos, label: pos }))]}
        />
        <ThemedSelect
          className="w-[calc(50%-4px)] sm:w-48"
          ariaLabel="Filter by team"
          value={teamFilter}
          onChange={setTeamFilter}
          placeholder="All teams"
          options={[{ value: "", label: "All teams" }, ...teams.map((t) => ({ value: t.abbreviation, label: t.full_name }))]}
        />
        {filtersActive && (
          <Button
            variant="ghost"
            onClick={() => {
              setSearchQuery("");
              setPositionFilter("");
              setTeamFilter("");
            }}
          >
            Clear filters
          </Button>
        )}
        <div className="ml-auto flex items-center gap-3">
          {!loading && !error && (
            <span className="num text-xs text-ink-faint">
              {filtersActive ? `${filteredRankings.length} of ${rankings.length}` : `${rankings.length} players`}
            </span>
          )}
          <Segmented
            size="sm"
            ariaLabel="Stat mode"
            value={usePerGameStats ? "pg" : "tot"}
            onChange={(v) => setUsePerGameStats(v === "pg")}
            options={[
              { value: "pg", label: "Per game" },
              { value: "tot", label: "Totals" },
            ]}
          />
        </div>
      </div>

      <div className="panel overflow-hidden">
        <div ref={scrollRef} className="max-h-[calc(100vh-260px)] min-h-[320px] overflow-auto">
          <table className="w-full border-separate border-spacing-0 text-[13px]">
            <thead>
              <tr>
                <th className="sticky left-0 top-0 z-30 w-12 border-b border-line bg-surface py-2.5 pl-4 pr-2">
                  <HeaderButton id="rank" label="#" title="Rank by value" align="left" />
                </th>
                <th className="sticky left-12 top-0 z-30 min-w-[200px] border-b border-r border-line bg-surface px-3 py-2.5">
                  <HeaderButton id="player" label="Player" title="Player name" align="left" />
                </th>
                {COLUMNS.map((c) => (
                  <th
                    key={c.id}
                    className={cx("sticky top-0 z-20 border-b border-line bg-surface px-3 py-2.5", c.width, c.id === "value" && "pr-4")}
                  >
                    <HeaderButton id={c.id} label={c.label} title={c.title} align={c.align} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading &&
                Array.from({ length: 14 }).map((_, i) => (
                  <tr key={i}>
                    <td colSpan={colSpan} className="border-b border-line px-4 py-[11px]">
                      <div className="h-3 animate-pulse rounded-sm bg-raised" style={{ width: `${88 - (i % 5) * 9}%` }} />
                    </td>
                  </tr>
                ))}
              {error && (
                <tr>
                  <td colSpan={colSpan} className="px-4 py-16 text-center text-[13px] text-loss-text">
                    Couldn&apos;t load rankings: {error}
                  </td>
                </tr>
              )}
              {!loading && !error && rankings.length === 0 && (
                <tr>
                  <td colSpan={colSpan} className="px-4 py-16 text-center text-[13px] text-ink-faint">
                    No rankings data available.
                  </td>
                </tr>
              )}
              {!loading && !error && filteredRankings.length === 0 && rankings.length > 0 && (
                <tr>
                  <td colSpan={colSpan} className="px-4 py-16 text-center text-[13px] text-ink-faint">
                    No players match these filters.
                  </td>
                </tr>
              )}
              {!loading &&
                !error &&
                paginatedRankings.map((row) => (
                  <tr key={row.player_id} className="group">
                    <td className="num sticky left-0 z-10 border-b border-line bg-surface py-2 pl-4 pr-2 text-ink-ghost group-hover:bg-raised">
                      {rankByPlayerId.get(row.player_id) ?? "—"}
                    </td>
                    <td className="sticky left-12 z-10 whitespace-nowrap border-b border-r border-line bg-surface px-3 py-2 font-medium text-ink group-hover:bg-raised">
                      {row.full_name}
                    </td>
                    {COLUMNS.map((c) => {
                      const { content, className } = c.cell(row);
                      return (
                        <td
                          key={c.id}
                          className={cx(
                            "whitespace-nowrap border-b border-line px-3 py-2 group-hover:bg-white/[0.025]",
                            c.align === "right" ? "text-right" : "text-left",
                            c.id === "value" && "pr-4",
                            className
                          )}
                        >
                          {content}
                        </td>
                      );
                    })}
                  </tr>
                ))}
            </tbody>
          </table>
        </div>

        {!loading && !error && rankingsSorted.length > 0 && (
          <div className="flex items-center justify-between gap-4 border-t border-line px-4 py-2">
            <span className="num text-xs text-ink-faint">
              {firstIdx}–{lastIdx} of {rankingsSorted.length}
            </span>
            {totalPages > 1 && (
              <div className="flex items-center gap-1">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  disabled={currentPage === 1}
                  aria-label="Previous page"
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <span className="num px-1 text-xs text-ink-muted">
                  {currentPage} / {totalPages}
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  disabled={currentPage === totalPages}
                  aria-label="Next page"
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            )}
          </div>
        )}
      </div>
    </Container>
  );
}
