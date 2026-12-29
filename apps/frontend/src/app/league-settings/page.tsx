"use client";

import { useState, useEffect, useMemo, type ReactNode } from "react";
import { Check, ChevronDown } from "lucide-react";
import {
  getLeagueSettings,
  setLeagueSettings,
  type PointsSettings,
  type CategorySettings,
  type LeagueSettings,
  type RosterSettings,
  DEFAULT_ROSTER_SETTINGS,
} from "@/lib/league-settings";
import { ThemedSelect } from "@/components/ThemedSelect";
import { ThemedNumberInput } from "@/components/ThemedNumberInput";
import { Button, Container, PageHeader, Segmented, cx } from "@/components/ui";

const DEFAULT_POINTS_SETTINGS: PointsSettings = {
  points: 1,
  assists: 1.5,
  rebounds: 1.2,
  offensiveRebounds: 1.0,
  defensiveRebounds: 1.0,
  steals: 3,
  blocks: 3,
  turnovers: -1,
  fieldGoalsMade: 0.5,
  fieldGoalsAttempted: -0.5,
  freeThrowsMade: 1,
  freeThrowsAttempted: -0.5,
  threePointersMade: 3,
  doubleDoubles: 5,
  tripleDoubles: 10,
  technicalFouls: -2,
  flagrantFouls: -5,
  minutesPlayed: 0,
};

const DEFAULT_CATEGORIES: CategorySettings[] = [
  { name: "Points (PTS)", enabled: true },
  { name: "Assists (AST)", enabled: true },
  { name: "Rebounds (REB)", enabled: true },
  { name: "Steals (STL)", enabled: true },
  { name: "Blocks (BLK)", enabled: true },
  { name: "Turnovers (TO)", enabled: true, inverted: true },
  { name: "Field Goal % (FG%)", enabled: true },
  { name: "Free Throw % (FT%)", enabled: true },
  { name: "3-Pointers Made (3PM)", enabled: true },
  { name: "Double-Doubles", enabled: false },
  { name: "Triple-Doubles", enabled: false },
];

const PRESET_FORMATS = {
  espn: {
    points: 1,
    assists: 2,
    rebounds: 1,
    offensiveRebounds: 0,
    defensiveRebounds: 0,
    steals: 4,
    blocks: 4,
    turnovers: -2,
    fieldGoalsMade: 2,
    fieldGoalsAttempted: -1,
    freeThrowsMade: 1,
    freeThrowsAttempted: -1,
    threePointersMade: 1,
    doubleDoubles: 0,
    tripleDoubles: 0,
    technicalFouls: 0,
    flagrantFouls: 0,
    minutesPlayed: 0,
  },
  yahoo: {
    points: 1,
    assists: 1.5,
    rebounds: 1.2,
    offensiveRebounds: 0,
    defensiveRebounds: 0,
    steals: 3,
    blocks: 3,
    turnovers: -1,
    fieldGoalsMade: 0,
    fieldGoalsAttempted: 0,
    freeThrowsMade: 0,
    freeThrowsAttempted: 0,
    threePointersMade: 0,
    doubleDoubles: 0,
    tripleDoubles: 0,
    technicalFouls: 0,
    flagrantFouls: 0,
    minutesPlayed: 0,
  },
  sleeper: {
    points: 1,
    assists: 1.5,
    rebounds: 1.2,
    offensiveRebounds: 0,
    defensiveRebounds: 0,
    steals: 3,
    blocks: 3,
    turnovers: -1,
    fieldGoalsMade: 0,
    fieldGoalsAttempted: 0,
    freeThrowsMade: 0,
    freeThrowsAttempted: 0,
    threePointersMade: 0,
    doubleDoubles: 0,
    tripleDoubles: 0,
    technicalFouls: 0,
    flagrantFouls: 0,
    minutesPlayed: 0,
  },
};

export default function LeagueSettingsPage() {
  const [leagueName, setLeagueName] = useState("My Fantasy League");
  const [leagueFormat, setLeagueFormat] = useState<"points" | "category">(
    "points"
  );
  const [pointsSettings, setPointsSettings] = useState<
    Record<string, number | "">
  >(DEFAULT_POINTS_SETTINGS);
  const [categories, setCategories] =
    useState<CategorySettings[]>(DEFAULT_CATEGORIES);
  const [categoryFormat, setCategoryFormat] = useState<"h2h" | "roto">("h2h");
  const [selectedPreset, setSelectedPreset] = useState<
    "custom" | "espn" | "yahoo" | "sleeper"
  >("custom");
  const [showAdvancedPoints, setShowAdvancedPoints] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [rosterSettings, setRosterSettings] = useState<Record<keyof RosterSettings, number | "">>(DEFAULT_ROSTER_SETTINGS);
  const [teamsInLeague, setTeamsInLeague] = useState<number | "">(12);
  // Dirty tracking: compare the form against a snapshot taken after load and after each save.
  const snapshot = useMemo(
    () =>
      JSON.stringify({
        leagueName,
        leagueFormat,
        pointsSettings,
        categories,
        categoryFormat,
        selectedPreset,
        rosterSettings,
        teamsInLeague,
      }),
    [leagueName, leagueFormat, pointsSettings, categories, categoryFormat, selectedPreset, rosterSettings, teamsInLeague]
  );
  const [savedSnapshot, setSavedSnapshot] = useState<string | null>(null);
  const [captureToken, setCaptureToken] = useState(0);
  useEffect(() => {
    setSavedSnapshot(snapshot);
    // Only re-capture when a load or save asks for it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [captureToken]);
  const dirty = savedSnapshot != null && snapshot !== savedSnapshot;

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const showSaveSuccess = () => {
    setSaveSuccess(true);
    setCaptureToken((t) => t + 1);
    setTimeout(() => setSaveSuccess(false), 2500);
  };

  const rosterNum = (v: number | ""): number => (v === "" || v == null ? 0 : Number(v));

  const normalizeTeamsInLeague = (): number => {
    const raw = rosterNum(teamsInLeague);
    if (raw === 0) return 12;
    return Math.min(36, Math.max(2, Math.floor(raw)));
  };

  useEffect(() => {
    const saved = getLeagueSettings();
    setCaptureToken((t) => t + 1);
    if (!saved) return;
    if (saved.leagueName != null) setLeagueName(saved.leagueName);
    if (saved.leagueFormat) setLeagueFormat(saved.leagueFormat);
    if (saved.pointsSettings && typeof saved.pointsSettings === "object")
      setPointsSettings((prev) => ({
        ...DEFAULT_POINTS_SETTINGS,
        ...prev,
        ...saved.pointsSettings,
      } as Record<string, number | "">));
    if (Array.isArray(saved.categories) && saved.categories.length > 0)
      setCategories(saved.categories);
    if (saved.categoryFormat) setCategoryFormat(saved.categoryFormat);
    if (saved.selectedPreset) setSelectedPreset(saved.selectedPreset);
    if (saved.rosterSettings && typeof saved.rosterSettings === "object")
      setRosterSettings((prev) => ({ ...DEFAULT_ROSTER_SETTINGS, ...prev, ...saved.rosterSettings } as Record<keyof RosterSettings, number | "">));
    if (
      typeof saved.teamsInLeague === "number" &&
      Number.isFinite(saved.teamsInLeague) &&
      saved.teamsInLeague >= 2 &&
      saved.teamsInLeague <= 36
    ) {
      setTeamsInLeague(saved.teamsInLeague);
    }
  }, []);

  const handleSave = () => {
    // Save both formats' settings so switching formats never discards the other one's data.
    const numericPoints: PointsSettings = {};
    for (const k of Object.keys(DEFAULT_POINTS_SETTINGS)) {
      const v = pointsSettings[k];
      numericPoints[k] = v === "" || v == null ? 0 : Number(v);
    }
    const rosterToSave: RosterSettings = {
      pg: rosterNum(rosterSettings.pg),
      sg: rosterNum(rosterSettings.sg),
      sf: rosterNum(rosterSettings.sf),
      pf: rosterNum(rosterSettings.pf),
      c: rosterNum(rosterSettings.c),
      g: rosterNum(rosterSettings.g),
      f: rosterNum(rosterSettings.f),
      util: rosterNum(rosterSettings.util),
      bench: rosterNum(rosterSettings.bench),
    };
    const teamsInLeagueToSave = normalizeTeamsInLeague();
    const settings: LeagueSettings = {
      leagueName,
      leagueFormat,
      teamsInLeague: teamsInLeagueToSave,
      selectedPreset,
      pointsSettings: numericPoints,
      categories,
      categoryFormat,
      rosterSettings: rosterToSave,
    };
    setLeagueSettings(settings);
    setTeamsInLeague(teamsInLeagueToSave);
    setPointsSettings(numericPoints);
    setRosterSettings(rosterToSave);
    showSaveSuccess();
  };

  const handlePresetChange = (
    preset: "custom" | "espn" | "yahoo" | "sleeper"
  ) => {
    setSelectedPreset(preset);
    if (preset !== "custom") {
      setPointsSettings({ ...DEFAULT_POINTS_SETTINGS, ...PRESET_FORMATS[preset] });
    }
  };

  const handlePointsChange = (key: string, value: number | "") => {
    setPointsSettings((prev) => ({ ...prev, [key]: value }));
    setSelectedPreset("custom");
  };

  const toggleCategory = (index: number) => {
    setCategories((prev) => prev.map((c, i) => (i === index ? { ...c, enabled: !c.enabled } : c)));
  };

  const handleRosterChange = (position: keyof RosterSettings, value: number | "") => {
    setRosterSettings((prev) => ({ ...prev, [position]: value === "" ? "" : Math.max(0, value) }));
  };

  const getTotalRosterSpots = (): number =>
    (Object.values(rosterSettings) as (number | "")[]).reduce<number>((sum, val) => sum + rosterNum(val), 0);
  const getStartingSpots = (): number => getTotalRosterSpots() - rosterNum(rosterSettings.bench);

  const pointsCategories = [
    { key: "points", label: "Points (PTS)", description: "Points scored" },
    { key: "assists", label: "Assists (AST)", description: "Assists" },
    {
      key: "rebounds",
      label: "Rebounds (REB)",
      description: "Total rebounds",
    },
    { key: "steals", label: "Steals (STL)", description: "Steals" },
    { key: "blocks", label: "Blocks (BLK)", description: "Blocked shots" },
    {
      key: "turnovers",
      label: "Turnovers (TO)",
      description: "Turnovers (usually negative)",
    },
    {
      key: "threePointersMade",
      label: "3-Pointers Made (3PM)",
      description: "Three-pointers made",
    },
    {
      key: "freeThrowsMade",
      label: "Free Throws Made (FTM)",
      description: "Free throws made",
    },
  ];

  const advancedPointsCategories = [
    {
      key: "offensiveRebounds",
      label: "Offensive Rebounds (OREB)",
      description: "Offensive rebounds",
    },
    {
      key: "defensiveRebounds",
      label: "Defensive Rebounds (DREB)",
      description: "Defensive rebounds",
    },
    {
      key: "fieldGoalsMade",
      label: "Field Goals Made (FGM)",
      description: "Field goals made",
    },
    {
      key: "fieldGoalsAttempted",
      label: "Field Goals Attempted (FGA)",
      description: "Field goal attempts",
    },
    {
      key: "freeThrowsAttempted",
      label: "Free Throws Attempted (FTA)",
      description: "Free throw attempts",
    },
    {
      key: "doubleDoubles",
      label: "Double-Doubles",
      description: "Double-doubles achieved",
    },
    {
      key: "tripleDoubles",
      label: "Triple-Doubles",
      description: "Triple-doubles achieved",
    },
    {
      key: "technicalFouls",
      label: "Technical Fouls",
      description: "Technical fouls (usually negative)",
    },
    {
      key: "flagrantFouls",
      label: "Flagrant Fouls",
      description: "Flagrant fouls (usually negative)",
    },
    {
      key: "minutesPlayed",
      label: "Minutes Played",
      description: "Minutes played",
    },
  ];

  const ROSTER_FIELDS: { key: keyof RosterSettings; code: string; name: string }[] = [
    { key: "pg", code: "PG", name: "Point guard" },
    { key: "sg", code: "SG", name: "Shooting guard" },
    { key: "sf", code: "SF", name: "Small forward" },
    { key: "pf", code: "PF", name: "Power forward" },
    { key: "c", code: "C", name: "Center" },
    { key: "g", code: "G", name: "Guard" },
    { key: "f", code: "F", name: "Forward" },
    { key: "util", code: "UTIL", name: "Utility" },
    { key: "bench", code: "BN", name: "Bench" },
  ];

  const enabledCategoryCount = categories.filter((c) => c.enabled).length;

  const renderPointsRow = (k: string, label: string) => {
    const m = label.match(/^(.*?)\s*\(([^)]+)\)$/);
    const name = m ? m[1] : label;
    const abbr = m ? m[2] : null;
    const v = pointsSettings[k];
    const negative = typeof v === "number" && v < 0;
    return (
      <div key={k} className="flex items-center justify-between gap-4 px-4 py-2">
        <label htmlFor={`pts-${k}`} className="min-w-0 truncate text-[13px] text-ink-muted" title={label}>
          {abbr && <span className="num mr-2 inline-block w-10 text-2xs text-ink-ghost">{abbr}</span>}
          {name}
        </label>
        <ThemedNumberInput
          id={`pts-${k}`}
          className={cx("w-24 shrink-0", negative && "[&_input]:text-loss-text")}
          value={v === "" || v == null ? "" : v}
          onChange={(nv) => handlePointsChange(k, nv)}
          step={0.5}
          allowEmpty
        />
      </div>
    );
  };

  return (
    <div className="pb-32">
      <Container className="max-w-[960px] pt-8">
        <PageHeader
          title="League settings"
          description="Match these to your fantasy platform. Rankings, trade values and team analysis all use them. Saved in this browser."
        />

        <div className="divide-y divide-line">
          <Section title="League" description="Name and size. League size sets how deep the simulated draft goes in team analysis.">
            <div className="grid gap-4 sm:grid-cols-[1fr_160px]">
              <Field label="League name" htmlFor="league-name">
                <input
                  id="league-name"
                  className="input"
                  value={leagueName}
                  onChange={(e) => setLeagueName(e.target.value)}
                  placeholder="My Fantasy League"
                />
              </Field>
              <Field label="Teams" htmlFor="teams-in-league" hint="2–36">
                <ThemedNumberInput
                  id="teams-in-league"
                  className="h-9"
                  value={teamsInLeague === "" || teamsInLeague == null ? "" : teamsInLeague}
                  onChange={(v) => setTeamsInLeague(v)}
                  min={2}
                  max={36}
                  allowEmpty
                />
              </Field>
            </div>
          </Section>

          <Section title="Scoring" description="Points leagues add up weighted stats. Category leagues compare each stat separately.">
            <div className="grid gap-2 sm:grid-cols-2">
              {(
                [
                  { value: "points", title: "Points", body: "Each stat is worth a set number of points" },
                  { value: "category", title: "Categories", body: "Win or lose each stat, H2H or Roto" },
                ] as const
              ).map((opt) => {
                const active = leagueFormat === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setLeagueFormat(opt.value)}
                    className={cx(
                      "flex items-start gap-3 rounded border px-3.5 py-3 text-left transition-colors",
                      active ? "border-accent/60 bg-accent-soft" : "border-line bg-canvas hover:border-line-strong"
                    )}
                  >
                    <span
                      className={cx(
                        "mt-0.5 flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border",
                        active ? "border-accent" : "border-line-strong"
                      )}
                    >
                      {active && <span className="h-1.5 w-1.5 rounded-full bg-accent" />}
                    </span>
                    <span>
                      <span className="block text-[13px] font-medium text-ink">{opt.title}</span>
                      <span className="mt-0.5 block text-xs text-ink-faint">{opt.body}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </Section>

          <Section
            title="Roster"
            description="Slots per position. The trade analyzer builds your roster from these."
            aside={
              <span className="num text-xs text-ink-faint">
                {getStartingSpots()} starters · {rosterNum(rosterSettings.bench)} bench · {getTotalRosterSpots()} total
              </span>
            }
          >
            <div className="grid grid-cols-2 gap-px overflow-hidden rounded border border-line bg-line sm:grid-cols-3">
              {ROSTER_FIELDS.map(({ key, code, name }) => (
                <div key={key} className="flex items-center justify-between gap-3 bg-surface px-3 py-2.5">
                  <label htmlFor={`roster-${key}`} className="min-w-0">
                    <span className="num block text-xs font-medium text-ink">{code}</span>
                    <span className="block truncate text-2xs text-ink-faint">{name}</span>
                  </label>
                  <ThemedNumberInput
                    id={`roster-${key}`}
                    className="w-24 shrink-0"
                    value={rosterSettings[key] === "" || rosterSettings[key] == null ? "" : rosterSettings[key]}
                    onChange={(v) => handleRosterChange(key, v)}
                    min={0}
                    allowEmpty
                  />
                </div>
              ))}
            </div>
          </Section>

          {leagueFormat === "points" && (
            <Section
              title="Point values"
              description="Points awarded per stat. Use negative values for stats that cost you, like turnovers."
              aside={
                <div className="flex items-center gap-2">
                  <span className="text-xs text-ink-faint">Preset</span>
                  <ThemedSelect
                    ariaLabel="Scoring preset"
                    value={selectedPreset}
                    onChange={(v) => handlePresetChange(v as "custom" | "espn" | "yahoo" | "sleeper")}
                    options={[
                      { value: "custom", label: "Custom" },
                      { value: "espn", label: "ESPN" },
                      { value: "yahoo", label: "Yahoo" },
                      { value: "sleeper", label: "Sleeper" },
                    ]}
                    align="right"
                    className="w-32"
                  />
                </div>
              }
            >
              <div className="overflow-hidden rounded border border-line bg-surface">
                <div className="grid divide-line md:grid-cols-2 md:divide-x">
                  {[0, 1].map((col) => (
                    <div key={col} className="divide-y divide-line">
                      {pointsCategories
                        .filter((_, i) => i % 2 === col)
                        .map(({ key, label }) => renderPointsRow(key, label))}
                    </div>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setShowAdvancedPoints(!showAdvancedPoints)}
                  aria-expanded={showAdvancedPoints}
                  className="flex w-full items-center justify-between border-t border-line px-4 py-2.5 text-left text-xs text-ink-faint transition-colors hover:bg-white/[0.02] hover:text-ink"
                >
                  <span>
                    {showAdvancedPoints ? "Hide" : "Show"} advanced stats
                    <span className="num ml-1.5 text-ink-ghost">{advancedPointsCategories.length}</span>
                  </span>
                  <ChevronDown className={cx("h-3.5 w-3.5 transition-transform", showAdvancedPoints && "rotate-180")} />
                </button>

                {showAdvancedPoints && (
                  <div className="grid border-t border-line md:grid-cols-2 md:divide-x md:divide-line">
                    {[0, 1].map((col) => (
                      <div key={col} className="divide-y divide-line">
                        {advancedPointsCategories
                          .filter((_, i) => i % 2 === col)
                          .map(({ key, label }) => renderPointsRow(key, label))}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </Section>
          )}

          {leagueFormat === "category" && (
            <Section
              title="Categories"
              description="Turn on the stats your league counts. A standard 9-cat league uses everything except double- and triple-doubles."
              aside={
                <Segmented
                  size="sm"
                  ariaLabel="Category scoring type"
                  value={categoryFormat}
                  onChange={setCategoryFormat}
                  options={[
                    { value: "h2h", label: "Head-to-head" },
                    { value: "roto", label: "Roto" },
                  ]}
                />
              }
            >
              <div className="mb-2 text-xs text-ink-faint">
                <span className="num text-ink-muted">{enabledCategoryCount}</span> of {categories.length} active
              </div>
              <div className="grid gap-px overflow-hidden rounded border border-line bg-line sm:grid-cols-2">
                {categories.map((category, index) => (
                  <label
                    key={category.name}
                    className="flex cursor-pointer items-center justify-between gap-3 bg-surface px-3.5 py-2.5 transition-colors hover:bg-raised"
                  >
                    <span className="min-w-0">
                      <span className={cx("block text-[13px]", category.enabled ? "text-ink" : "text-ink-faint")}>
                        {category.name}
                      </span>
                      {category.inverted && <span className="block text-2xs text-ink-ghost">Lower is better</span>}
                    </span>
                    <input type="checkbox" checked={category.enabled} onChange={() => toggleCategory(index)} className="peer sr-only" />
                    <span
                      aria-hidden
                      className="relative h-[18px] w-8 shrink-0 rounded-full bg-line-strong transition-colors after:absolute after:left-[2px] after:top-[2px] after:h-[14px] after:w-[14px] after:rounded-full after:bg-ink-muted after:transition-transform peer-checked:bg-accent peer-checked:after:translate-x-[14px] peer-checked:after:bg-white peer-focus-visible:ring-2 peer-focus-visible:ring-accent/60"
                    />
                  </label>
                ))}
              </div>
            </Section>
          )}
        </div>
      </Container>

      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-canvas/90 backdrop-blur-md">
        <Container className="flex h-14 max-w-[960px] items-center justify-between gap-4">
          <span className="flex items-center gap-2 text-xs" role="status">
            {saveSuccess ? (
              <>
                <Check className="h-3.5 w-3.5 text-win-text" />
                <span className="text-ink-muted">Settings saved</span>
              </>
            ) : dirty ? (
              <>
                <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden />
                <span className="text-ink-muted">Unsaved changes</span>
              </>
            ) : (
              <span className="text-ink-ghost">All changes saved</span>
            )}
          </span>
          <div className="flex items-center gap-2">
            {dirty && (
              <Button variant="ghost" onClick={() => window.location.reload()}>
                Discard
              </Button>
            )}
            <Button variant="primary" onClick={handleSave} disabled={!dirty && !saveSuccess}>
              Save changes
            </Button>
          </div>
        </Container>
      </div>
    </div>
  );
}

function Section({
  title,
  description,
  aside,
  children,
}: {
  title: string;
  description: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="grid gap-4 py-7 md:grid-cols-[220px_1fr] md:gap-10">
      <div>
        <h2 className="text-[13px] font-semibold text-ink">{title}</h2>
        <p className="mt-1 text-xs leading-relaxed text-ink-faint">{description}</p>
      </div>
      <div className="min-w-0">
        {aside && <div className="mb-3 flex justify-end">{aside}</div>}
        {children}
      </div>
    </section>
  );
}

function Field({
  label,
  htmlFor,
  hint,
  children,
}: {
  label: string;
  htmlFor: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div>
      <label htmlFor={htmlFor} className="mb-1.5 flex items-baseline justify-between text-xs text-ink-muted">
        {label}
        {hint && <span className="text-2xs text-ink-ghost">{hint}</span>}
      </label>
      {children}
    </div>
  );
}
