// What changed (GLOSSARY: What changed (Metrics), Polarity, Heads-up; spec 0126): the Metrics that moved furthest outside their own usual range in the window the widget is set to,
// biggest first. Each row is at least 44 px, opens the Metric's page, says an arrow AND a word ("up", "down") besides its tone, the value, a short phrase ("highest in 14 months")
// and a small trend. It never says why. "n more are steady" is a count only, the viewer's own. Every word is drawn as text (names are untrusted). On a live dashboard the facts are asked
// of the server for this person (the core decides which Metrics they may see, even for "all"); a View Link, Snapshot or deck draws the Metrics it was given with the same pure ranking.
"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { CanvasData, Point, Widget } from "@ziffr/core/types";
import { formatValue } from "@ziffr/core/format";
import { periodStart, type Span } from "@ziffr/core/periods";
import type { NumberStyle } from "@ziffr/core/number-style";
import { rankMoves, windowStart, type MoveRow, type WhatChangedFacts } from "@ziffr/core/what-changed-rank";

const TONE = { good: "text-good", bad: "text-bad", neutral: "text-muted-foreground" } as const;
const MARK = { up: { arrow: "↑", word: "up" }, down: { arrow: "↓", word: "down" } } as const;

/** A small trend of the last values: a line that reads without colour. */
function Trend({ values }: { values: number[] }) {
  if (values.length < 2) return null;
  const [lo, hi] = [Math.min(...values), Math.max(...values)];
  const span = hi - lo || 1;
  const pts = values.map((v, i) => `${((i / (values.length - 1)) * 40).toFixed(1)},${(14 - ((v - lo) / span) * 12).toFixed(1)}`).join(" ");
  return <svg aria-hidden viewBox="0 0 40 16" className="h-4 w-10 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><polyline points={pts} /></svg>;
}

/** What changed, drawn from facts already read for this person. */
export function WhatChangedFactsView({ facts, style }: { facts: WhatChangedFacts; style: NumberStyle }) {
  if (facts.busy) return <p className="p-3 widget-text-sm text-muted-foreground" data-testid="what-changed">Too many to sort right now. Try again in a moment.</p>;
  const steady = facts.steady > 0 ? `${facts.steady} ${facts.steady === 1 ? "is" : "are"} steady` : null;
  if (!facts.rows.length && !steady) return <p className="p-3 widget-text-sm text-muted-foreground" data-testid="what-changed">Nothing has moved in this time.</p>;
  return (
    <div className="flex h-full min-w-0 flex-col gap-1 overflow-y-auto p-3 widget-text-sm" data-testid="what-changed">
      {!facts.rows.length && <p className="widget-text-xs text-muted-foreground">Nothing has moved outside its usual range in this time.</p>}
      <ul className="flex flex-col">
        {facts.rows.map((r: MoveRow) => {
          const mark = MARK[r.direction];
          return (
            <li key={r.id} className="border-t border-border first:border-t-0">
              <Link href={`/metrics/${encodeURIComponent(r.slug)}`} className="flex min-h-11 items-center gap-2 rounded-[var(--radius-control)] px-1 py-2 hover:bg-muted/50" data-direction={r.direction} data-tone={r.tone}>
                <span aria-hidden className={`w-5 shrink-0 text-lg font-bold leading-tight ${TONE[r.tone]}`}>{mark.arrow}</span>
                <span className="min-w-0 flex-1">
                  <span className="block break-words font-medium text-foreground">{r.name}</span>
                  <span className="block break-words widget-text-xs text-muted-foreground"><span className={`font-medium ${TONE[r.tone]}`}>{mark.word}</span>, {r.phrase}</span>
                </span>
                <span className={`flex shrink-0 flex-col items-end ${TONE[r.tone]}`}>
                  <span className="font-medium tabular-nums text-foreground">{formatValue(r.unit, r.value, style)}</span>
                  <Trend values={r.trend} />
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      {facts.more > 0 && <p className="widget-text-xs text-muted-foreground">{facts.more} more you can see have moved and are not shown here.</p>}
      {steady && <p className="border-t border-border pt-2 widget-text-xs text-muted-foreground" data-testid="what-changed-steady">{steady}</p>}
    </div>
  );
}

/** The query of the widget's window, for the server. */
const windowQuery = (s: Widget["settings"]) => `window=${s.changeWindow ?? "week"}${s.changeWindow === "since" && s.changeSince ? `&since=${s.changeSince}` : ""}`;

/** The What changed widget: asked of the server on a live dashboard, drawn from the page's own data elsewhere. */
export function WhatChanged({ widget, data, forPerson }: { widget: Pick<Widget, "metric_ids" | "settings">; data: CanvasData; forPerson?: boolean }) {
  const all = widget.settings.metricSource === "all";
  const key = `${all ? "all=1" : `ids=${widget.metric_ids.join(",")}`}&${windowQuery(widget.settings)}`;
  const [asked, setAsked] = useState<{ key: string; facts: WhatChangedFacts } | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!forPerson) return;
    let live = true;
    setFailed(false);
    fetch(`/api/canvas/what-changed?${key}`, { credentials: "same-origin" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("refused"))))
      .then((facts: WhatChangedFacts) => { if (live) setAsked({ key, facts }); })
      .catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [forPerson, key]);
  const local = useMemo(() => {
    const metrics = data.metrics.filter((m) => m.kind !== "rating" && !m.archived_at && !m.inputs_withheld && (all ? !m.hidden_from_lists : widget.metric_ids.includes(m.id)));
    // Final values of finished periods only, as the server's reading has them: a value awaiting Approval and the period under way are left out (a gap), and "today" is the data's own day (a Snapshot's or frozen View Link's), not the day it is looked at.
    const today = data.today ?? new Date().toISOString().slice(0, 10);
    const points = new Map<number, Point[]>(metrics.map((m) => {
      const waiting = new Set(data.pending?.[m.id] ?? []);
      const running = periodStart(today, m.period as Span, data.yearStart);
      return [m.id, (data.series[m.slug] ?? []).filter((p) => !waiting.has(p.period) && !p.toDate && p.period < running)];
    }));
    return rankMoves(metrics, points, { from: windowStart(widget.settings, today) });
  }, [data, all, widget.metric_ids, widget.settings]);
  if (!forPerson) return <WhatChangedFactsView facts={local} style={data.numberStyle} />;
  if (failed) return <p className="p-3 widget-text-sm text-muted-foreground">What changed could not be loaded. Try again in a moment.</p>;
  if (!asked || asked.key !== key) return <div aria-busy="true" aria-label="Loading what changed" className="h-full min-h-16 w-full animate-pulse rounded-[var(--radius-control)] bg-muted/40" />;
  return <WhatChangedFactsView facts={asked.facts} style={data.numberStyle} />;
}
