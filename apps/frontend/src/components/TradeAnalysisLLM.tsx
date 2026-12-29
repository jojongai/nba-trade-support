"use client";

import type { FantasyPlayer } from "@/types/players";
import {
  type LLMTradeResponse,
  SAMPLE_LLM_RESPONSE,
  SAMPLE_REJECT_RESPONSE,
  SAMPLE_NEUTRAL_RESPONSE,
} from "@/lib/llm-response";
import { Button, Spinner, cx } from "@/components/ui";

export interface TradeAnalysisLLMProps {
  tradingAway: FantasyPlayer[];
  receiving: FantasyPlayer[];
  /** Net trade value (receiving sum minus trading away sum). */
  valueDelta: number;
  ppgDelta?: number;
  apgDelta?: number;
  /** Parsed API response when analysis succeeded. */
  llmResponse?: LLMTradeResponse | null;
  /** True while the backend is running the model. */
  llmLoading?: boolean;
  /** Set when the API failed or returned invalid JSON. */
  llmError?: string | null;
  onRetry?: () => void;
}

function pickMockResponse(valueDelta: number): LLMTradeResponse {
  if (valueDelta > 10) return SAMPLE_LLM_RESPONSE;
  if (valueDelta < -10) return SAMPLE_REJECT_RESPONSE;
  return SAMPLE_NEUTRAL_RESPONSE;
}

const VERDICT = {
  accept: { word: "Accept", sub: "This trade improves your team", dot: "bg-win", text: "text-win-text", bar: "bg-win" },
  reject: { word: "Decline", sub: "You give up more than you get", dot: "bg-loss", text: "text-loss-text", bar: "bg-loss" },
  neutral: { word: "Your call", sub: "Close enough that fit decides it", dot: "bg-even", text: "text-even-text", bar: "bg-even" },
} as const;

/** Verdict panel: headline call, confidence, written reasoning. */
export function TradeAnalysisLLM({
  tradingAway,
  receiving,
  valueDelta,
  llmResponse = null,
  llmLoading = false,
  llmError = null,
  onRetry,
}: TradeAnalysisLLMProps) {
  if (tradingAway.length === 0 || receiving.length === 0) {
    return null;
  }

  if (llmLoading) {
    return (
      <section className="panel p-5" aria-busy="true">
        <div className="flex items-center gap-2 text-[13px] text-ink-muted">
          <Spinner />
          Writing the analysis…
        </div>
        <div className="mt-5 space-y-2.5">
          {[92, 100, 78, 0, 64, 70, 58].map((w, i) =>
            w === 0 ? (
              <div key={i} className="h-3" />
            ) : (
              <div key={i} className="h-2.5 animate-pulse rounded-sm bg-raised" style={{ width: `${w}%` }} />
            )
          )}
        </div>
      </section>
    );
  }

  if (llmError) {
    return (
      <section className="panel p-5">
        <p className="text-[13px] font-medium text-ink">The written analysis didn&apos;t load</p>
        <p className="mt-1 text-[13px] text-loss-text">{llmError}</p>
        <p className="mt-2 text-xs text-ink-faint">
          Check that the API is running and <code className="num text-ink-muted">OPENAI_API_KEY</code> is set. The
          category impact still works without it.
        </p>
        {onRetry && (
          <Button size="sm" className="mt-4" onClick={onRetry}>
            Try again
          </Button>
        )}
      </section>
    );
  }

  const response: LLMTradeResponse = llmResponse ?? pickMockResponse(valueDelta);
  const v = VERDICT[response.verdict] ?? VERDICT.neutral;
  const score = Math.min(100, Math.max(0, response.verdict_score));

  return (
    <section className="panel overflow-hidden">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line px-5 py-4">
        <div>
          <div className="label mb-1.5">Verdict</div>
          <div className="flex items-center gap-2.5">
            <span className={cx("h-2 w-2 rounded-full", v.dot)} aria-hidden />
            <span className={cx("text-[24px] font-semibold leading-none tracking-tight", v.text)}>{v.word}</span>
          </div>
          <p className="mt-1.5 text-xs text-ink-faint">{v.sub}</p>
        </div>
        <div className="w-40 text-right">
          <div className="flex items-baseline justify-end gap-1">
            <span className="num text-[24px] font-medium leading-none text-ink">{score}</span>
            <span className="num text-xs text-ink-ghost">/100</span>
          </div>
          <div className="mt-2 h-1 overflow-hidden rounded-full bg-raised">
            <div className={cx("h-full rounded-full", v.bar)} style={{ width: `${score}%` }} />
          </div>
          <p className="mt-1 text-2xs text-ink-ghost">Confidence</p>
        </div>
      </div>

      <div className="space-y-5 px-5 py-5">
        <p className="text-[14px] leading-[1.65] text-ink">{response.summary}</p>

        <div className="grid gap-5 sm:grid-cols-2 sm:gap-6">
          <ReasonList title="For" items={response.pros} marker="+" tone="text-win-text" />
          <ReasonList title="Against" items={response.cons} marker="−" tone="text-loss-text" />
        </div>

        {response.recommendation && (
          <div className="rounded border border-line bg-canvas px-4 py-3">
            <div className="label mb-1">Bottom line</div>
            <p className="text-[13px] leading-relaxed text-ink-muted">{response.recommendation}</p>
          </div>
        )}

        {response.insights.length > 0 && (
          <div>
            <div className="label mb-2">Notes</div>
            <ul className="divide-y divide-line border-y border-line">
              {response.insights.map((insight, i) => (
                <li key={i} className="py-2 text-[13px] leading-relaxed text-ink-muted">
                  {insight}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}

function ReasonList({ title, items, marker, tone }: { title: string; items: string[]; marker: string; tone: string }) {
  return (
    <div>
      <div className="label mb-2">{title}</div>
      {items.length === 0 ? (
        <p className="text-[13px] text-ink-ghost">Nothing notable.</p>
      ) : (
        <ul className="space-y-2">
          {items.map((t, i) => (
            <li key={i} className="flex gap-2.5 text-[13px] leading-relaxed text-ink-muted">
              <span className={cx("num shrink-0 select-none", tone)} aria-hidden>
                {marker}
              </span>
              <span className="min-w-0">{t}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
