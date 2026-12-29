"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Check } from "lucide-react";
import { getLeagueSettings, DEFAULT_ROSTER_SETTINGS } from "@/lib/league-settings";
import { fetchRankings, rankingsSeasonLabel, type RankingRow } from "@/lib/api";
import { computeRankingValueScores } from "@/lib/trade-value";
import { Container, buttonClass, cx } from "@/components/ui";

type SetupState = { leagueSaved: boolean; leagueMeta: string; filled: number; slots: number; give: number; get: number };

/** Reads what the user has already set up (all browser-local) so the checklist reflects reality. */
function readSetup(): SetupState {
  const s = getLeagueSettings();
  const rs = { ...DEFAULT_ROSTER_SETTINGS, ...(s?.rosterSettings ?? {}) };
  const slots = Object.values(rs).reduce((a, b) => a + (Number(b) || 0), 0);
  let filled = 0;
  let give = 0;
  let get = 0;
  try {
    const raw = window.localStorage.getItem("nba-trade-support/trade-analyzer-state");
    const t = raw ? JSON.parse(raw) : null;
    if (t) {
      filled = Array.isArray(t.roster) ? t.roster.filter(Boolean).length : 0;
      give = Array.isArray(t.tradingAway) ? t.tradingAway.length : 0;
      get = Array.isArray(t.receiving) ? t.receiving.length : 0;
    }
  } catch {
    // ignore unreadable storage
  }
  const format = s?.leagueFormat === "category" ? "categories" : "points";
  return {
    leagueSaved: Boolean(s),
    leagueMeta: s ? `${s.teamsInLeague ?? 12} teams, ${format}` : "",
    filled,
    slots,
    give,
    get,
  };
}

export default function Home() {
  const [rows, setRows] = useState<RankingRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [setup, setSetup] = useState<SetupState | null>(null);

  useEffect(() => setSetup(readSetup()), []);

  useEffect(() => {
    let cancelled = false;
    fetchRankings()
      .then((d) => !cancelled && setRows(d))
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, []);

  const top = useMemo(() => {
    if (!rows) return [];
    const scores = computeRankingValueScores(rows, "general");
    return [...rows]
      .map((r) => ({ r, v: scores.get(r.player_id) ?? -Infinity }))
      .sort((a, b) => b.v - a.v)
      .slice(0, 8);
  }, [rows]);

  return (
    <Container className="pb-24">
      <section className="grid gap-12 pb-16 pt-14 lg:grid-cols-[1.1fr_1fr] lg:gap-16 lg:pt-20">
        <div className="flex flex-col justify-center">
          <h1 className="max-w-xl text-[40px] font-semibold leading-[1.08] tracking-[-0.025em] text-ink sm:text-[48px]">
            Know whether a trade helps you before you accept it.
          </h1>
          <p className="mt-5 max-w-lg text-[15px] leading-relaxed text-ink-muted">
            Compare both sides by trade value and by every scoring category, weighted to your league&apos;s
            settings. Then find the players who fill your roster&apos;s weak spots.
            {rows && rankingsSeasonLabel(rows) && (
              <span className="text-ink-faint"> Stats are from the {rankingsSeasonLabel(rows)} season to date.</span>
            )}
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link href="/trade-analyzer" className={cx(buttonClass("primary"), "h-10 px-4")}>
              Evaluate a trade
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link href="/player-rankings" className={cx(buttonClass("ghost"), "h-10 px-4")}>
              Browse rankings
            </Link>
          </div>
        </div>

        <div className="panel overflow-hidden">
          <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
            <span className="label">Top of the board</span>
            <Link href="/player-rankings" className="text-xs text-ink-faint transition-colors hover:text-ink">
              Full rankings →
            </Link>
          </div>
          <table className="w-full text-[13px]">
            <thead>
              <tr className="text-ink-ghost">
                <th className="label w-10 py-2 pl-4 text-left">#</th>
                <th className="label py-2 text-left">Player</th>
                <th className="label py-2 text-right">PPG</th>
                <th className="label py-2 text-right">RPG</th>
                <th className="label py-2 text-right">APG</th>
                <th className="label py-2 pr-4 text-right">Value</th>
              </tr>
            </thead>
            <tbody>
              {!rows &&
                !failed &&
                Array.from({ length: 8 }).map((_, i) => (
                  <tr key={i} className="border-t border-line">
                    <td colSpan={6} className="px-4 py-[11px]">
                      <div className="h-3 animate-pulse rounded-sm bg-raised" style={{ width: `${70 - i * 4}%` }} />
                    </td>
                  </tr>
                ))}
              {failed && (
                <tr className="border-t border-line">
                  <td colSpan={6} className="px-4 py-10 text-center text-xs text-ink-faint">
                    Rankings are unavailable. Check that the API is running.
                  </td>
                </tr>
              )}
              {top.map(({ r, v }, i) => {
                const gp = r.GP || 1;
                return (
                  <tr key={r.player_id} className="border-t border-line">
                    <td className="num py-2 pl-4 text-ink-ghost">{i + 1}</td>
                    <td className="py-2">
                      <span className="text-ink">{r.full_name}</span>
                      <span className="ml-2 text-xs text-ink-ghost">{r.team_abbreviation}</span>
                    </td>
                    <td className="num py-2 text-right text-ink-muted">{((r.PTS ?? 0) / gp).toFixed(1)}</td>
                    <td className="num py-2 text-right text-ink-muted">{((r.REB ?? 0) / gp).toFixed(1)}</td>
                    <td className="num py-2 text-right text-ink-muted">{((r.AST ?? 0) / gp).toFixed(1)}</td>
                    <td className="num py-2 pr-4 text-right text-ink">{Number.isFinite(v) ? v.toFixed(2) : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="border-t border-line pt-10">
        <div className="grid gap-8 md:grid-cols-[220px_1fr] md:gap-10">
          <div>
            <h2 className="text-[13px] font-semibold text-ink">Get set up</h2>
            <p className="mt-1 text-xs leading-relaxed text-ink-faint">
              Three steps, once. Everything is saved in this browser.
            </p>
          </div>
          <ul className="divide-y divide-line rounded-md border border-line">
            {[
              {
                title: "Match your league settings",
                body: "Scoring type, roster slots and league size. All values are weighted to these.",
                done: setup?.leagueSaved ?? false,
                status: setup?.leagueSaved ? setup.leagueMeta : "Using defaults",
                href: "/league-settings",
                cta: setup?.leagueSaved ? "Edit" : "Set up",
              },
              {
                title: "Enter your roster",
                body: "Fill each slot once, so every trade starts from your actual team.",
                done: Boolean(setup && setup.slots > 0 && setup.filled >= setup.slots),
                status: setup ? `${Math.min(setup.filled, setup.slots)} of ${setup.slots} slots filled` : "",
                href: "/trade-analyzer",
                cta: setup && setup.filled > 0 ? "Continue" : "Start",
              },
              {
                title: "Evaluate a trade",
                body: "Choose who you give and who you get to see the value balance, category impact and a verdict.",
                done: Boolean(setup && setup.give > 0 && setup.get > 0),
                status: setup && (setup.give > 0 || setup.get > 0) ? `${setup.give}-for-${setup.get} in progress` : "No trade yet",
                href: "/trade-analyzer",
                cta: "Open",
              },
            ].map((step) => (
              <li key={step.title} className="flex items-center gap-4 px-4 py-3.5">
                <span
                  className={cx(
                    "flex h-5 w-5 shrink-0 items-center justify-center rounded-full border",
                    step.done ? "border-win/50 bg-win/10 text-win-text" : "border-line-strong text-transparent"
                  )}
                  aria-label={step.done ? "Done" : "Not done"}
                >
                  <Check className="h-3 w-3" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-[13px] font-medium text-ink">{step.title}</div>
                  <p className="mt-0.5 text-xs text-ink-faint">{step.body}</p>
                </div>
                {setup && <span className="hidden shrink-0 text-xs text-ink-faint sm:block">{step.status}</span>}
                <Link href={step.href} className={cx(buttonClass("secondary", "sm"), "shrink-0")}>
                  {step.cta}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </Container>
  );
}
