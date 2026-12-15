"use client";
// The results of the Analysis Canvas (GLOSSARY: Analysis Canvas, Method, Takeaway; spec 0041): what a Method worked out, shown directly
// under the canvas and not in the side panel, so the Metrics and their answer are read together. The newest comes first; the last three
// are kept on the page (older ones are not, and nothing is saved until the person saves it as a widget). Each is the card a
// saved widget is drawn in (ticket #3161), titled with its question: the chart of the result (ticket #1076), drawn from the very numbers of its
// words, then the words, which are its text alternative; what can be done with it stands outside the card. A result carries only what the core gave this person: the Takeaway and the ids and names of Metrics they see.
import { useEffect, useRef, useTransition } from "react";
import { BookmarkPlus, FileDown } from "lucide-react";
import type { EntryView, PickerRun } from "@ziffr/core/analysis-picker";
import { WidgetCard } from "@/components/widget-card";
import { AnalysisResult } from "@/views/analysis-body";
import { JudgementLine } from "@/components/judgement-line";
import { ResultCharts } from "@/views/result";
import type { NumberStyle } from "@ziffr/core/number-style";
import type { YearStart } from "@ziffr/core/periods";
import { keepAsWidget } from "./save-widget";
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

/** One result: the very card a saved widget is drawn in, with the same body (chart, then words), so it looks like the widget it becomes. Its Full screen button sits where a widget's Maximise button does; what can be done with the result stands under the card. */
function ResultCard({ item, focus, writing }: { item: ResultItem; focus: boolean; writing: Writing }) {
  const [pending, start] = useTransition();
  const card = useRef<HTMLElement>(null);
  // The newest result is scrolled to, so a person who asked from the panel lands on the answer, the whole card and not only its title.
  useEffect(() => {
    if (!focus) return;
    card.current?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
  }, [focus]);
  const save = () => {
    const { done, title } = item;
    const name = window.prompt("Save to your widgets as:", done.widget!.offered ? item.entry.generic : title);
    if (!name) return;
    start(() => keepAsWidget(done.widget!, name));
  };
  const words = `result-${item.key}-words`;
  const { takeaway } = item.done;
  const draw = <ResultCharts chart={takeaway.chart} describedBy={words} style={writing.style} yearStart={writing.yearStart} />;
  const hasChart = !!takeaway.chart && takeaway.chart.length > 0;
  return (
    <section ref={card} className="space-y-2 max-md:scroll-mb-[calc(3.25rem+1px+env(safe-area-inset-bottom))]" aria-label={`Result: ${item.title}`}>
      <WidgetCard
        title={item.title}
        scaled={false}
        titleClass="whitespace-normal"
        action={hasChart && <FullScreenButton name={item.title} className="-mr-1.5 max-md:-my-2.5">{draw}</FullScreenButton>}
      >
        <div className="@container min-h-0 flex-1">
          <AnalysisResult takeaway={takeaway} words={words} style={writing.style} yearStart={writing.yearStart} picture={<div data-result-chart>{draw}</div>} />
        </div>
      </WidgetCard>
      {item.about.length > 0 && <p dir="auto" className="break-words text-xs text-muted-foreground">About {item.about.join(", ")}</p>}
      <ResultActions item={item} pending={pending} save={save} />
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
