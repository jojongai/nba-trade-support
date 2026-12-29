"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { TeamAnalysisResults } from "@/components/TeamAnalysisResults";
import { Container, Spinner, buttonClass } from "@/components/ui";
import { loadTeamAnalysisResultsPayload, type TeamAnalysisResultsPayload } from "@/lib/team-analysis-storage";

export default function TeamAnalysisResultsPage() {
  const [payload, setPayload] = useState<TeamAnalysisResultsPayload | null>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    setPayload(loadTeamAnalysisResultsPayload());
  }, []);

  if (!mounted) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <Spinner />
      </div>
    );
  }

  if (!payload) {
    return (
      <Container className="max-w-xl pt-24">
        <h1 className="text-[22px] font-semibold tracking-tight text-ink">No analysis yet</h1>
        <p className="mt-2 text-[13px] leading-relaxed text-ink-muted">
          Fill your roster in the Trade Analyzer, then choose <span className="text-ink">Analyze my team</span>. You
          get a percentile for each category against a simulated league, plus specific trade targets. Results open
          here when it finishes.
        </p>
        <Link href="/trade-analyzer" className={`${buttonClass("primary")} mt-6`}>
          Go to Trade Analyzer
        </Link>
      </Container>
    );
  }

  return <TeamAnalysisResults teamAnalysis={payload.teamAnalysis} llm={payload.llm} roster={payload.roster} />;
}
