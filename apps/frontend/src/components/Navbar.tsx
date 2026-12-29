"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { getLeagueSettings } from "@/lib/league-settings";
import { cx } from "@/components/ui";

const LINKS = [
  { href: "/trade-analyzer", label: "Trade Analyzer" },
  { href: "/team-analysis-results", label: "Team Analysis" },
  { href: "/player-rankings", label: "Rankings" },
  { href: "/league-settings", label: "League" },
];

export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden>
      <circle cx="12" cy="12" r="9.25" stroke="currentColor" strokeWidth="1.5" />
      <path d="M2.75 12h18.5M12 2.75v18.5" stroke="currentColor" strokeWidth="1.5" />
      <path d="M5.6 5.3c2.3 1.9 3.6 4 3.6 6.7s-1.3 4.8-3.6 6.7M18.4 5.3c-2.3 1.9-3.6 4-3.6 6.7s1.3 4.8 3.6 6.7" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

export function Navbar() {
  const pathname = usePathname();
  const [league, setLeague] = useState<{ name: string; meta: string } | null>(null);

  // Re-read on navigation so the chip reflects a save on the League page.
  useEffect(() => {
    const s = getLeagueSettings();
    const teams = s?.teamsInLeague ?? 12;
    const format = s?.leagueFormat === "category" ? (s?.categoryFormat === "roto" ? "Roto" : "H2H Cats") : "Points";
    setLeague({ name: s?.leagueName?.trim() || "My League", meta: `${teams} teams · ${format}` });
  }, [pathname]);

  return (
    <header className="sticky top-0 z-50 border-b border-line bg-canvas/85 backdrop-blur-md">
      <div className="mx-auto flex h-12 max-w-[1280px] items-center gap-6 px-4 sm:px-6 lg:px-8">
        <Link href="/" className="flex shrink-0 items-center gap-2 text-ink">
          <BrandMark className="h-[18px] w-[18px] text-accent" />
          <span className="text-[13px] font-semibold tracking-tight">
            Trade Support
            <span className="ml-1.5 font-normal text-ink-faint">NBA</span>
          </span>
        </Link>

        <nav className="-mb-px flex h-full min-w-0 items-stretch gap-1 overflow-x-auto">
          {LINKS.map(({ href, label }) => {
            const active = pathname === href;
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                className={cx(
                  "flex items-center whitespace-nowrap border-b-2 px-2.5 text-[13px] transition-colors",
                  active ? "border-accent text-ink" : "border-transparent text-ink-faint hover:text-ink"
                )}
              >
                {label}
              </Link>
            );
          })}
        </nav>

        {league && (
          <Link
            href="/league-settings"
            className="ml-auto hidden shrink-0 items-center gap-2 rounded border border-line px-2.5 py-1 text-xs transition-colors hover:border-line-strong md:flex"
            title="Edit league settings"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-win" aria-hidden />
            <span className="max-w-[160px] truncate text-ink-muted">{league.name}</span>
            <span className="text-ink-ghost">{league.meta}</span>
          </Link>
        )}
      </div>
    </header>
  );
}
