// The Goals heatmap (GLOSSARY: Goals heatmap, Goal tile, Rating, Step, Scale; spec 0124 section 3): rows are Goals, columns the last 8 periods of ONE cadence, each cell in
// the tone of its Step with the Step written in it (a number, or Y/M/N), so colour is never the only signal. A dashed empty cell is "no check-in", a grey "n/a" is Not
// applicable. A row is one tap target of at least 44 px that opens the Rating's Metric page; the Goal names stay in view while the period cells scroll sideways inside
// this widget's own box only (the page never scrolls sideways), opening on the newest periods. Every word is drawn as text (names and Scale labels are untrusted);
// tones come from the one rule (stepTone) through the Design Tokens (scale-bar.tsx). On a live dashboard the grid is asked of the server for this person (the core
// decides which Ratings they may see, even for "all"); a View Link, Snapshot or deck draws the Ratings it was given with the same pure grid.
"use client";
import { askGoals } from "@/lib/goals-ask";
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

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** The short column header: "26 Oct" for days and weeks, "Oct" for months; the year (two digits) only on the first column and where it changes. Quarters and years keep the core's label. */
export function shortHeader(start: string, label: string, period: Period, previousStart?: string): { top: string; year: string } {
  const [y, m, d] = start.split("-").map(Number);
  if (!y || !m || !d) return { top: label, year: "" };
  const year = previousStart === undefined || Number(previousStart.slice(0, 4)) !== y ? `'${String(y).slice(2)}` : "";
  if (period === "day" || period === "week") return { top: `${d} ${MONTHS[m - 1]}`, year };
  if (period === "month") return { top: MONTHS[m - 1], year };
  return { top: label, year: "" };
}

/** The grid drawn from facts already read for this person. */
export function GoalsHeatmapFactsView({ facts }: { facts: GoalsHeatmapFacts }) {
  const scroller = useRef<HTMLDivElement>(null);
  // Open on the newest periods: scroll so the newest columns fill the room beside the names and the first one shown starts exactly where the names end,
  // never half under them (the trailing padding below makes that position reachable).
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const place = () => {
      const heads = Array.from(el.querySelectorAll<HTMLElement>("[data-heat-head]"));
      const names = el.querySelector<HTMLElement>("[data-heat-names]");
      if (heads.length < 2 || !names) { el.scrollLeft = el.scrollWidth; return; }
      const edge = names.offsetWidth + 4; // names plus the gap
      // Positions inside the scrolled content (the box itself is not the offset parent).
      const at = (h: HTMLElement) => h.getBoundingClientRect().left - el.getBoundingClientRect().left + el.scrollLeft;
      const pitch = at(heads[1]) - at(heads[0]);
      const fit = Math.max(1, Math.floor((el.clientWidth - edge + 4) / pitch));
      el.scrollLeft = at(heads[Math.max(0, heads.length - fit)]) - edge;
    };
    place();
    if (typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(place);
    watch.observe(el);
    return () => watch.disconnect();
  }, [facts]);
  if (!facts.rows.length) return <p className="p-3 widget-text-sm text-muted-foreground" data-testid="goals-heatmap">{facts.other ? `No Goals check in ${PERIOD_ADVERB[facts.period]}. The ${facts.other} you can see check in at another rhythm.` : "No Goals to show yet."}</p>;
  return (
    <div className="flex h-full min-w-0 flex-col gap-2 p-3 widget-text-sm" data-testid="goals-heatmap">
      {/* Snap with the name column's width as padding, so no period column is ever half under the names; the trailing padding lets the newest column snap in full. */}
      <div ref={scroller} className="min-h-0 min-w-0 flex-1 snap-x snap-mandatory scroll-pl-[96px] overflow-auto overscroll-x-contain min-[400px]:scroll-pl-[108px]" data-testid="goals-heatmap-scroll">
        <div className="flex w-max min-w-full flex-col gap-1 pr-9">
          <div className="flex items-end gap-1">
            <span data-heat-names className="sticky left-0 z-10 w-[92px] self-stretch shrink-0 bg-card min-[400px]:w-[104px]" />
            {facts.columns.map((c, i) => {
              const h = shortHeader(c.start, c.label, facts.period, facts.columns[i - 1]?.start);
              // Short words on the page; the full words in the name a screen reader and a hover give.
              return <span key={c.start} data-heat-head role="img" aria-label={c.label} title={c.label} className="flex w-[calc(2rem*var(--widget-scale,1))] shrink-0 snap-start flex-col items-center text-center text-[10px] leading-4 text-muted-foreground">{/* A compact card: day over month, so neighbours never run together, and no year. */}<span className="whitespace-nowrap in-data-compact:w-min in-data-compact:whitespace-normal">{h.top}</span><span className="h-4 whitespace-nowrap in-data-compact:hidden">{h.year}</span></span>;
            })}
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
      <p className="widget-text-xs text-muted-foreground in-data-compact:hidden">Dashed cell: no check-in. Grey: not applicable.{facts.other ? ` ${facts.other} Goal${facts.other === 1 ? "" : "s"} you can see check in at another rhythm and ${facts.other === 1 ? "is" : "are"} not shown here.` : ""}{facts.more ? ` ${facts.more} more Goals are not shown.` : ""}</p>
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
    askGoals<GoalsHeatmapFacts>("goals-heatmap", key)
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
