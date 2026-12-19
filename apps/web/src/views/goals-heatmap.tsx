// The Goals heatmap (GLOSSARY: Goals heatmap, Goal tile, Rating, Step, Scale; spec 0124 section 3): rows are Goals, columns the last 8 periods of ONE cadence, each cell in
// the tone of its Step with the Step written in it (a number, or Y/M/N), so colour is never the only signal. A dashed empty cell is "no check-in", a grey "n/a" is Not
// applicable. A row is one tap target of at least 44 px that opens the Rating's Metric page; the Goal names stay in view while the period cells scroll sideways inside
// this widget's own box only (the page never scrolls sideways), opening on the newest periods. Every word is drawn as text (names and Scale labels are untrusted);
// tones come from the one rule (stepTone) through the Design Tokens (scale-bar.tsx). On a live dashboard the grid is asked of the server for this person (the core
// decides which Ratings they may see, even for "all"); a View Link, Snapshot or deck draws the Ratings it was given with the same pure grid.
"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import type { CanvasData, Metric, Period, Widget } from "@ziffr/core/types";
import { heatmapFacts, type GoalsHeatmapFacts, type HeatCell } from "@ziffr/core/goals-heatmap-rollup";
import { TONE_FILL } from "@/components/scale-bar";

/** The text colour that reads on each tone's fill. */
const TONE_INK = { good: "text-white", bad: "text-white", middling: "text-neutral-950", neutral: "text-foreground" } as const;

const CELL = "flex h-[calc(2rem*var(--widget-scale,1))] w-[calc(2rem*var(--widget-scale,1))] shrink-0 items-center justify-center rounded-md widget-text-xs font-semibold";

function Cell({ cell, column }: { cell: HeatCell; column: string }) {
  if (cell === null) return <span className={`${CELL} border-[1.5px] border-dashed border-muted-foreground/50`} data-cell="empty"><span className="sr-only">{column}: no check-in</span></span>;
  if (cell.na) return <span className={`${CELL} bg-muted text-foreground`} data-cell="na"><span className="sr-only">{column}: </span>n/a</span>;
  return <span className={`${CELL} ${TONE_FILL[cell.tone]} ${TONE_INK[cell.tone]}`} data-cell="step" data-tone={cell.tone} title={`${column}: ${cell.words}`}><span className="sr-only">{column}: {cell.words} </span><span aria-hidden>{cell.text}</span></span>;
}

/** The grid drawn from facts already read for this person. */
export function GoalsHeatmapFactsView({ facts }: { facts: GoalsHeatmapFacts }) {
  const scroller = useRef<HTMLDivElement>(null);
  // Open on the newest periods: the scroll box starts at its right end.
  useEffect(() => { const el = scroller.current; if (el) el.scrollLeft = el.scrollWidth; }, [facts]);
  if (!facts.rows.length) return <p className="p-3 widget-text-sm text-muted-foreground" data-testid="goals-heatmap">{facts.other ? `No Goals check in ${PERIOD_ADVERB[facts.period]}. The ${facts.other} you can see check in at another rhythm.` : "No Goals to show yet."}</p>;
  return (
    <div className="flex h-full min-w-0 flex-col gap-2 p-3 widget-text-sm" data-testid="goals-heatmap">
      <div ref={scroller} className="min-h-0 min-w-0 flex-1 overflow-auto overscroll-x-contain" data-testid="goals-heatmap-scroll">
        <div className="flex w-max min-w-full flex-col gap-1">
          <div className="flex items-end gap-1" aria-hidden>
            <span className="sticky left-0 z-10 w-[92px] shrink-0 bg-card min-[400px]:w-[104px]" />
            {facts.columns.map((c) => <span key={c.start} className="w-8 shrink-0 text-center text-[11px] leading-4 text-muted-foreground">{c.label}</span>)}
          </div>
          {facts.rows.map((r) => (
            <Link key={r.id} href={`/metrics/${encodeURIComponent(r.slug)}`} className="group flex min-h-11 items-center gap-1 rounded-[var(--radius-control)] hover:bg-muted/50" data-testid="goals-heatmap-row">
              <span className="sticky left-0 z-10 flex min-h-11 w-[92px] shrink-0 flex-col justify-center bg-card pr-1 group-hover:bg-muted min-[400px]:w-[104px]">
                {/* A very long name stops at two lines (the full name stays in the text the link is named from, and in the title), so a row stays short. */}
                <span title={r.name} className="line-clamp-2 break-words widget-text-xs font-semibold leading-4 text-foreground">{r.name}</span>
                <span className="break-words widget-text-xs leading-4 text-muted-foreground">{r.scale}</span>
              </span>
              {r.cells.map((cell, i) => <Cell key={facts.columns[i].start} cell={cell} column={facts.columns[i].label} />)}
            </Link>
          ))}
        </div>
      </div>
      <p className="widget-text-xs text-muted-foreground">Dashed cell: no check-in. Grey: not applicable.{facts.other ? ` ${facts.other} Goal${facts.other === 1 ? "" : "s"} you can see check in at another rhythm and ${facts.other === 1 ? "is" : "are"} not shown here.` : ""}{facts.more ? ` ${facts.more} more Goals are not shown.` : ""}</p>
    </div>
  );
}

const PERIOD_ADVERB: Record<Period, string> = { day: "daily", week: "weekly", month: "monthly", quarter: "quarterly", year: "yearly" };

/** The Goals heatmap widget: asked of the server on a live dashboard, drawn from the page's own data elsewhere. */
export function GoalsHeatmap({ widget, data, forPerson }: { widget: Pick<Widget, "metric_ids" | "settings">; data: CanvasData; forPerson?: boolean }) {
  const all = widget.settings.ratingSource === "all";
  const period = widget.settings.heatmapPeriod;
  const key = `${all ? "all=1" : `ids=${widget.metric_ids.join(",")}`}${period ? `&period=${period}` : ""}`;
  const [asked, setAsked] = useState<{ key: string; facts: GoalsHeatmapFacts } | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!forPerson) return;
    let live = true;
    setFailed(false);
    fetch(`/api/canvas/goals-heatmap?${key}`, { credentials: "same-origin" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("refused"))))
      .then((facts: GoalsHeatmapFacts) => { if (live) setAsked({ key, facts }); })
      .catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [forPerson, key]);
  const local = useMemo(() => {
    const ratings = data.metrics.filter((m: Metric) => m.kind === "rating" && !m.archived_at && (all ? !m.hidden_from_lists : widget.metric_ids.includes(m.id)));
    // The day comes from the page (a Snapshot's or link's own day); without one, the newest period answered stands in for it, never the browser's clock.
    // A page's series leave Not applicable out, so a link or Snapshot shows that period as no check-in.
    const answered = ratings.flatMap((m) => (data.series[m.slug] ?? []).map((pt) => pt.period)).sort();
    const today = data.today ?? answered.at(-1);
    return heatmapFacts(today ? ratings : [], data.series, {}, { chosen: period, yearStart: data.yearStart, today: today ?? "1970-01-01" });
  }, [data, all, period, widget.metric_ids]);
  if (!forPerson) return <GoalsHeatmapFactsView facts={local} />;
  if (failed) return <p className="p-3 widget-text-sm text-muted-foreground">The Goals could not be loaded. Try again in a moment.</p>;
  if (!asked || asked.key !== key) return <div aria-busy="true" aria-label="Loading Goals" className="h-full min-h-16 w-full animate-pulse rounded-[var(--radius-control)] bg-muted/40" />;
  return <GoalsHeatmapFactsView facts={asked.facts} />;
}
