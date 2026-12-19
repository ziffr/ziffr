// Overdue board (GLOSSARY: Overdue board, Due Date, Workflow, Prompt; spec 0126): the values that are late, due today or due soon, in three groups. Each row is at least 44 px, opens the
// Metric, says the lateness in words AND a sign besides its colour, and names the owner and who still owes it only where the server named them (it names nobody the viewer may not see).
// The one action is "Ask again" (the Workflow's reminder; the server works out whom). Every word is drawn as text (names are untrusted). On a live dashboard the board is asked of the
// server for this person, whose own day it keeps. A Snapshot or deck draws only a count, from its own day; a View Link never carries this widget.
"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { CanvasData, Metric, Widget } from "@ziffr/core/types";
import { frozenCount, lateWords, type BoardFacts, type BoardRow } from "@ziffr/core/overdue-board-rules";

const GROUPS = [
  { key: "overdue", title: "Overdue", mark: "!", tone: "text-bad" },
  { key: "dueToday", title: "Due today", mark: "•", tone: "text-foreground" },
  { key: "soon", title: "Due soon", mark: "○", tone: "text-muted-foreground" },
] as const;

/** One row; the button asks again and says what happened. */
function Row({ r, tone, mark, onAsked }: { r: BoardRow; tone: string; mark: string; onAsked: () => void }) {
  const [state, setState] = useState<"idle" | "busy" | string>("idle");
  const ask = async () => {
    setState("busy");
    // Imported when pressed: the action file reaches the database, which a view loaded in the browser (or a test) must not pull in.
    const res = await (await import("@/app/overdue-board-actions")).askAgainOnBoard(r.metricId, r.start);
    if (res && typeof res === "object" && "error" in res) return setState(String(res.error));
    setState(`Asked ${(res as { asked: number }).asked}`);
    onAsked();
  };
  return (
    <li className="flex flex-wrap items-center gap-2 border-t border-border first:border-t-0" data-group={r.group}>
      <Link href={`/metrics/${encodeURIComponent(r.slug)}`} className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-[var(--radius-control)] px-1 py-2 hover:bg-muted/50">
        <span aria-hidden className={`w-4 shrink-0 text-center font-bold ${tone}`}>{mark}</span>
        <span className="min-w-0 flex-1">
          <span className="block break-words font-medium text-foreground">{r.name}</span>
          <span className="block break-words widget-text-xs text-muted-foreground">
            <span className={`font-medium ${tone}`}>{lateWords(r)}</span>, {r.period}
            {r.owner ? `, owner ${r.owner}` : ""}
            {r.owedBy.length ? `, waiting for ${r.owedBy.join(", ")}` : ""}
          </span>
        </span>
      </Link>
      {r.canAsk && (
        <button type="button" disabled={state === "busy"} onClick={() => void ask()} className="min-h-11 shrink-0 rounded-[var(--radius-control)] border border-border px-3 text-sm hover:bg-muted/50 disabled:opacity-60">
          {state === "busy" ? "Asking…" : "Ask again"}
        </button>
      )}
      {state !== "idle" && state !== "busy" && <p className="w-full px-1 pb-1 widget-text-xs text-muted-foreground" role="status">{state}</p>}
    </li>
  );
}

/** The board, drawn from facts already read for this person. */
export function OverdueBoardFactsView({ facts, onAsked = () => {} }: { facts: BoardFacts; onAsked?: () => void }) {
  const total = facts.overdue.length + facts.dueToday.length + facts.soon.length;
  if (!total) return <p className="p-3 widget-text-sm text-muted-foreground" data-testid="overdue-board">Nothing is late or due in the next week.</p>;
  return (
    <div className="flex h-full min-w-0 flex-col gap-3 overflow-y-auto p-3 widget-text-sm" data-testid="overdue-board">
      {GROUPS.map((g) =>
        facts[g.key].length ? (
          <section key={g.key} aria-label={g.title}>
            <h3 className="widget-text-xs font-medium uppercase tracking-wide text-muted-foreground">{g.title} ({facts[g.key].length})</h3>
            <ul className="flex flex-col">{facts[g.key].map((r) => <Row key={r.key} r={r} tone={g.tone} mark={g.mark} onAsked={onAsked} />)}</ul>
          </section>
        ) : null,
      )}
      {facts.more > 0 && <p className="widget-text-xs text-muted-foreground">{facts.more} more you can see are not shown here.</p>}
    </div>
  );
}

/** The Overdue board: asked of the server on a live dashboard; a Snapshot or deck says only how many Metrics lack their latest value on its own day. */
export function OverdueBoard({ widget, data, forPerson }: { widget: Pick<Widget, "metric_ids" | "settings">; data: CanvasData; forPerson?: boolean }) {
  const all = widget.settings.metricSource === "all";
  const key = all ? "all=1" : `ids=${widget.metric_ids.join(",")}`;
  const [asked, setAsked] = useState<{ key: string; facts: BoardFacts } | null>(null);
  const [failed, setFailed] = useState(false);
  const [again, setAgain] = useState(0);
  useEffect(() => {
    if (!forPerson) return;
    let live = true;
    setFailed(false);
    fetch(`/api/canvas/overdue-board?${key}`, { credentials: "same-origin" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("refused"))))
      .then((facts: BoardFacts) => { if (live) setAsked({ key, facts }); })
      .catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [forPerson, key, again]);
  const frozen = useMemo(() => {
    if (forPerson) return null;
    // Only Metrics with a Workflow are on the board; the page's own day, never the browser's. Without that day nothing is said about lateness.
    const metrics = data.metrics.filter((m: Metric) => !!(m as Metric & { workflow_id?: number | null }).workflow_id && (all || widget.metric_ids.includes(m.id)));
    return frozenCount(metrics, data.series, data.pending, data.today, data.yearStart);
  }, [forPerson, data, all, widget.metric_ids]);
  if (!forPerson) {
    if (!frozen) return <p className="p-3 widget-text-sm text-muted-foreground" data-testid="overdue-board">The Overdue board is not kept here.</p>;
    return <p className="p-3 widget-text-sm text-foreground" data-testid="overdue-board">{frozen.late} of {frozen.of} {frozen.of === 1 ? "Metric was" : "Metrics were"} missing the latest value on that day. Names and due dates are not kept.</p>;
  }
  if (failed) return <p className="p-3 widget-text-sm text-muted-foreground">The Overdue board could not be loaded. Try again in a moment.</p>;
  if (!asked || asked.key !== key) return <div aria-busy="true" aria-label="Loading the Overdue board" className="h-full min-h-16 w-full animate-pulse rounded-[var(--radius-control)] bg-muted/40" />;
  return <OverdueBoardFactsView facts={asked.facts} onAsked={() => setAgain((n) => n + 1)} />;
}
