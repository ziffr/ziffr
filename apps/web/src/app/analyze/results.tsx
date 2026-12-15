"use client";
// The results of the Analysis Canvas (GLOSSARY: Analysis Canvas, Method, Takeaway; spec 0041): what a Method worked out, shown directly
// under the canvas and not in the side panel, so the Metrics and their answer are read together. The newest comes first; the last three
// are kept on the page (older ones are not, and nothing is saved until the person saves it as a widget). Each is a collapsible region
// titled with its question and the Metrics it is about. The answer comes first (ticket #2839); under it sits the chart of the result (ticket
// #1076), drawn from the very numbers of its words; the words are its text alternative. A result carries only what the core gave this person: the Takeaway and the ids and names of Metrics they see.
import { useEffect, useRef, useState, useTransition } from "react";
import { BookmarkPlus, ChevronDown, FileDown } from "lucide-react";
import type { EntryView, PickerRun } from "@ziffr/core/analysis-picker";
import { TakeawayView } from "@/components/takeaway-view";
import { JudgementLine } from "@/components/judgement-line";
import { ResultCharts } from "@/views/result";
import type { NumberStyle } from "@ziffr/core/number-style";
import type { YearStart } from "@ziffr/core/periods";
import { keepAsWidget } from "./save-widget";
import { cn } from "@/lib/utils";
import { FullScreenButton } from "@/components/full-screen";
import { Button } from "@/components/ui/button";

/** A result the core gave. */
export type Done = Extract<PickerRun, { ok: true }>;
/** One result on the page: the entry, its question in the Metrics' words, the names of the Metrics it is about, and the answer. */
export type ResultItem = { key: number; entry: EntryView; title: string; about: string[]; done: Done };

/** How many results stay under the canvas. */
export const KEPT_RESULTS = 3;

/** The new result first, then the ones before it, no more than `KEPT_RESULTS`. */
export function addResult(list: ResultItem[], next: ResultItem): ResultItem[] {
  return [next, ...list].slice(0, KEPT_RESULTS);
}

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** What can be done with a result: save it as a widget, or take it as a recipe file. Said plainly where it cannot be. */
function ResultActions({ item, pending, save }: { item: ResultItem; pending: boolean; save: () => void }) {
  const { done, entry } = item;
  return (
    <div className="space-y-1.5 text-xs text-muted-foreground">
      <div className="flex flex-wrap gap-2">
        {done.widget && <Button type="button" variant="outline" disabled={pending} onClick={save}><BookmarkPlus aria-hidden /> Save as widget</Button>}
        {done.recipe && (
          <Button type="button" variant="outline" onClick={() => download(`${entry.id}.analysis.json`, `${JSON.stringify(done.recipe, null, 2)}\n`)}><FileDown aria-hidden /> Download as Analysis Recipe</Button>
        )}
      </div>
      {!done.widget && <p>You can&rsquo;t save this one as a widget yet.</p>}
      {/* The file is only spoken of where there is one to take. */}
      {done.recipe && <p>The Analysis Recipe is this Method with its Slots left open. An Owner or Admin can add it to the Workspace from the Playground, and export it as a Starter Kit under Settings.</p>}
    </div>
  );
}

/** How a result writes its numbers and names its periods: the Workspace's own. */
export type Writing = { style: NumberStyle; yearStart: YearStart };

/** The chart of a result with its Full screen button; empty where the Method has no picture. The full view draws the same chart from the same numbers again, larger; nothing more is given to it. */
function ChartWithFullScreen({ item, body, writing }: { item: ResultItem; body: string; writing: Writing }) {
  const chart = item.done.takeaway.chart;
  const draw = <ResultCharts chart={chart} describedBy={`${body}-words`} style={writing.style} yearStart={writing.yearStart} />;
  return (
    <div data-result-chart>
      {chart && chart.length > 0 && <div className="-mb-1 flex justify-end"><FullScreenButton name={item.title} className="-my-1">{draw}</FullScreenButton></div>}
      {draw}
    </div>
  );
}

function ResultCard({ item, focus, writing }: { item: ResultItem; focus: boolean; writing: Writing }) {
  const [open, setOpen] = useState(true);
  const [pending, start] = useTransition();
  const head = useRef<HTMLHeadingElement>(null);
  const card = useRef<HTMLElement>(null);
  // The newest result gets focus and is scrolled to, so a person who asked from the panel lands on the answer. The whole card is
  // scrolled to, not its heading: the heading alone would stop at the bottom edge, with the answer under it still out of sight.
  useEffect(() => {
    if (!focus) return;
    head.current?.focus({ preventScroll: true });
    card.current?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
  }, [focus]);
  const save = () => {
    const { done, title } = item;
    const name = window.prompt("Save to your widgets as:", done.widget!.offered ? item.entry.generic : title);
    if (!name) return;
    start(() => keepAsWidget(done.widget!, name));
  };
  const body = `result-${item.key}`;
  return (
    <section ref={card} className="rounded-[var(--radius-card)] border border-[var(--border)] bg-card max-md:scroll-mb-[calc(3.25rem+1px+env(safe-area-inset-bottom))]" aria-label={`Result: ${item.title}`}>
      <h3 ref={head} tabIndex={-1} className="m-0 text-sm font-medium outline-none">
        <Button type="button" variant="ghost" aria-expanded={open} aria-controls={body} onClick={() => setOpen((o) => !o)} className="h-auto w-full min-w-0 items-start justify-start gap-2 whitespace-normal p-3 text-left font-medium">
          <ChevronDown aria-hidden className={cn("mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform", !open && "-rotate-90")} />
          <span className="min-w-0 flex-1">
            <span dir="auto" className="block break-words">{item.title}</span>
            {item.about.length > 0 && <span dir="auto" className="block break-words text-xs font-normal text-muted-foreground">About {item.about.join(", ")}</span>}
          </span>
        </Button>
      </h3>
      <div id={body} hidden={!open} className="space-y-3 px-3 pb-3">
        {/* The answer first, then its chart (ticket #2839): empty, and taking no room, where the Method has no picture. */}
        <TakeawayView
          id={`${body}-words`}
          takeaway={item.done.takeaway}
          picture={<ChartWithFullScreen item={item} body={body} writing={writing} />}
        />
        <ResultActions item={item} pending={pending} save={save} />
      </div>
    </section>
  );
}

/** The results under the canvas, newest first, each collapsible. Nothing is drawn until there is one. */
export function Results({ items, writing }: { items: ResultItem[]; writing: Writing }) {
  if (items.length === 0) return null;
  return (
    <div className="space-y-3" role="region" aria-label="Results">
      <h2 className="text-sm font-semibold">{items.length === 1 ? "Result" : `Results (the last ${items.length}, newest first)`}</h2>
      <JudgementLine />
      {items.map((item, i) => <ResultCard key={item.key} item={item} focus={i === 0} writing={writing} />)}
    </div>
  );
}
