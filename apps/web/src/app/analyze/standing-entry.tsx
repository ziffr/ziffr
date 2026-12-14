"use client";
// The entry "Where does each stand?" of the methods panel (GLOSSARY: Peer standing, Peers, Analysis Canvas; spec 0097, ticket 3). It
// sits after the other questions because it takes many Metrics of one kind (3 to 50) rather than a few in named Slots. The person
// ticks the Metrics on the canvas that measure the same thing, may name a day inside the period they want, and asks. With more peers
// than the Workspace's Feature Access allows the button is greyed and the reason is said in a line; the server checks it again.
// Where the canvas holds three or more of one kind it is shown first with those ticked (the core says which, #2843); a Metric
// calculated from others is never among them, and says so.
// The answer is shown in place: its words first, then the chart, as under the canvas. Only what the server returned is shown.
import { useEffect, useId, useRef, useState, useTransition } from "react";
import type { CanvasMetric } from "@ziffr/core/analysis-picker";
import type { Takeaway } from "@ziffr/core/takeaways/takeaway";
import type { NumberStyle } from "@ziffr/core/number-style";
import type { YearStart } from "@ziffr/core/periods";
import { standingRun, standingState } from "@/app/picker-actions";
import { TakeawayView } from "@/components/takeaway-view";
import { JudgementLine } from "@/components/judgement-line";
import { ResultCharts } from "@/views/result";
import { keepAsWidget } from "./save-widget";
import { BookmarkPlus, ChevronRight } from "lucide-react";
import type { PinnableWidget } from "@ziffr/core/analysis-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeCheckbox } from "@/components/ui/native-checkbox";
import { cn } from "@/lib/utils";

type Shown = { takeaway: Takeaway; style: NumberStyle; yearStart: YearStart; widget: PinnableWidget };

/** The question "Where does each stand?" with its Metrics and period; `canvas` is the Metrics the person sees on the canvas. */
export function StandingEntry({ canvas, suggested = [], calculated = [] }: { canvas: CanvasMetric[]; /** Ticked to begin with. */ suggested?: number[]; /** Calculated from others on the canvas: said beside them. */ calculated?: number[] }) {
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState<number[]>(suggested);
  const [on, setOn] = useState("");
  const [grey, setGrey] = useState<{ allowed: number; greyed: boolean; reason: string | null } | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [shown, setShown] = useState<Shown | null>(null);
  const [pending, start] = useTransition();
  const asked = useRef(0);
  const panel = useId();
  const words = useId();

  // How many peers the Workspace allows: asked again when the number picked changes, and a late answer for an older number is dropped.
  useEffect(() => {
    if (!open) return;
    const n = ++asked.current;
    standingState(chosen.length).then((s) => { if (n === asked.current) setGrey(s); }, () => undefined);
  }, [open, chosen.length]);

  const run = () => start(async () => {
    const n = ++asked.current;
    const res = await standingRun({ peers: chosen, on: on || undefined });
    if (n !== asked.current) return;
    setMessage(res.ok ? null : res.message);
    setShown(res.ok ? { takeaway: res.takeaway, style: res.style, yearStart: res.yearStart, widget: res.widget } : null);
  });
  const change = (ids: number[]) => { asked.current++; setChosen(ids); setMessage(null); setShown(null); };
  const few = chosen.length < 3;

  return (
    <section aria-label="Where does each stand?" className={cn("rounded-[var(--radius-card)] text-sm stock", open && "ring-1 ring-foreground/30")}>
      <Button type="button" variant="ghost" aria-expanded={open} aria-controls={panel} onClick={() => setOpen((o) => !o)} className="h-auto min-h-11 w-full min-w-0 items-start justify-start gap-1.5 whitespace-normal p-2.5 text-left font-normal">
        <ChevronRight aria-hidden className={cn("mt-0.5 size-3.5 shrink-0 text-muted-foreground transition-transform", open && "rotate-90")} />
        <span className="min-w-0 flex-1"><span className="break-words font-medium text-foreground">Where does each stand?</span><span className="block text-xs text-muted-foreground">Which of several Metrics that measure the same thing is best, and which is furthest from the middle.</span></span>
      </Button>
      {open && (
        <form id={panel} className="space-y-3 border-t border-[var(--border)] p-2.5" onSubmit={(ev) => { ev.preventDefault(); if (!few && !grey?.greyed) run(); }}>
          <fieldset className="text-xs text-muted-foreground">
            <legend className="mb-1">Which Metrics measure the same thing? <span>(3 or more, in the same unit)</span></legend>
            <div className="grid gap-x-4">
              {canvas.map((m) => (
                <label key={m.id} className="flex min-h-11 min-w-0 items-center gap-2 text-sm text-foreground">
                  <NativeCheckbox checked={chosen.includes(m.id)} onChange={(ev) => change(ev.target.checked ? [...chosen, m.id] : chosen.filter((i) => i !== m.id))} />
                  <span className="min-w-0"><span dir="auto" className="break-words">{m.name}</span>{calculated.includes(m.id) && <span className="block text-xs text-muted-foreground">Calculated from others here, so it is not ticked for you.</span>}</span>
                </label>
              ))}
              {canvas.length === 0 && <p>Put some Metrics on the canvas first.</p>}
            </div>
          </fieldset>
          <label className="block text-xs text-muted-foreground">A day in the period you want (optional)
            <Input type="date" lang="en-GB" min="1970-01-01" max="2100-12-31" value={on} onChange={(ev) => { setOn(ev.target.value); setMessage(null); setShown(null); }} className="mt-1" />
            <span className="mt-0.5 block">Left empty, it is the newest period in which at least 3 of them have a final value. Values still waiting for Approval do not count.</span>
          </label>
          {grey?.greyed && <p role="note" className="text-xs text-foreground/80"><span className="font-medium">Not now.</span> {grey.reason}</p>}
          <Button type="submit" variant="outline" disabled={pending || few || Boolean(grey?.greyed)}>{pending ? "Working it out…" : "Work it out"}</Button>
          {few && <p className="text-xs text-muted-foreground">Tick at least 3 Metrics.</p>}
          {message && <p role="alert" className="text-xs text-destructive">{message}</p>}
          {shown && (
            <div role="status" className="space-y-2 border-t border-[var(--border)] pt-3">
              <TakeawayView id={words} takeaway={shown.takeaway} picture={<ResultCharts chart={shown.takeaway.chart} describedBy={words} style={shown.style} yearStart={shown.yearStart} />} />
              <JudgementLine />
              {/* The widget keeps the picks and the day, never this result: it is worked out again, for whoever opens it, each time. */}
              <Button type="button" variant="outline" disabled={pending} onClick={() => { const name = window.prompt("Save to your widgets as:", "Where does each stand?"); if (name) start(() => keepAsWidget(shown.widget, name)); }}><BookmarkPlus aria-hidden /> Save as widget</Button>
            </div>
          )}
        </form>
      )}
    </section>
  );
}
