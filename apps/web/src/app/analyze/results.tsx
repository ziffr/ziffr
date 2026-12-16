"use client";
// The results of the Analysis Canvas (GLOSSARY: Analysis Canvas, Method, Takeaway; spec 0041): what a Method worked out, shown directly
// under the canvas and not in the side panel, so the Metrics and their Takeaway are read together. The newest comes first; the last three
// are kept on the page (older ones are not, and nothing is saved until the person saves it as a widget). A timeline (#3175): the newest
// is open and older ones fold to a line. Each is the card a
// saved widget is drawn in (ticket #3161), titled with its question: the chart of the result (ticket #1076), drawn from the very numbers of its
// words, then the words, which are its text alternative; what can be done with it stands outside the card. A result carries only what the core gave this person: the Takeaway and the ids and names of Metrics they see.
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { BookmarkPlus, FileDown, X } from "lucide-react";
import { toast } from "sonner";
import type { EntryView, PickerRun } from "@ziffr/core/analysis-picker";
import { WidgetCard } from "@/components/widget-card";
import { AnalysisResult } from "@/views/analysis-body";
import { JudgementLine } from "@/components/judgement-line";
import { ResultCharts } from "@/views/result";
import type { Suggestion } from "./sentence";
import type { NumberStyle } from "@ziffr/core/number-style";
import type { YearStart } from "@ziffr/core/periods";
import { keepAsWidget } from "./save-widget";
import { FullScreenButton } from "@/components/full-screen";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** A result the core gave. */
export type Done = Extract<PickerRun, { ok: true }>;
/** One result on the page: the entry, its question in the Metrics' words, the names of the Metrics it is about, and the Takeaway. */
export type ResultItem = { key: number; entry: EntryView; title: string; about: string[]; done: Done; /** The sentence that asked it ("Show me what is usual for Cost"), drawn above the card. */ asked?: string; /** The Metric of the first Slot and the settings as typed, so "Ask next" and "Change the question" can start from them. */ first?: number | null; settings?: Record<string, string> };

/** How many results stay under the canvas. */
const KEPT_RESULTS = 3;

/** The new result first, then the ones before it, no more than `KEPT_RESULTS`. */
function addResult(list: ResultItem[], next: ResultItem): ResultItem[] {
  return [next, ...list].slice(0, KEPT_RESULTS);
}

/** How long "Takeaway removed" offers its Undo. */
export const UNDO_MS = 8000;

/** The list without the result with this key. */
export function removeResult(list: ResultItem[], key: number): ResultItem[] {
  return list.filter((r) => r.key !== key);
}

/** The result back at the place it had (or last, if the list is shorter now), still no more than `KEPT_RESULTS`. */
export function restoreResult(list: ResultItem[], item: ResultItem, at: number): ResultItem[] {
  if (list.some((r) => r.key === item.key)) return list;
  const next = [...list];
  next.splice(Math.min(at, next.length), 0, item);
  return next.slice(0, KEPT_RESULTS);
}

/** The results on the page and how they change: a new one, taking one off (with a short Undo), and emptying all. Only this page's own copy is touched: a saved widget, a Recipe or anything on the server is never reached from here. */
export function useResults(initial: ResultItem[]) {
  const [items, setItems] = useState<ResultItem[]>(initial);
  const seq = useRef(0);
  const add = useCallback((r: Omit<ResultItem, "key">) => setItems((l) => addResult(l, { ...r, key: ++seq.current })), []);
  const clear = useCallback(() => setItems([]), []);
  const remove = useCallback((item: ResultItem, at: number) => {
    setItems((l) => removeResult(l, item.key));
    // The Takeaway itself is held by this closure until the toast ends, so Undo brings back the very same card.
    toast("Takeaway removed", { duration: UNDO_MS, action: { label: "Undo", onClick: () => setItems((l) => restoreResult(l, item, at)) } });
  }, []);
  return { items, add, remove, clear };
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
function ResultCard({ item, focus, writing, onRemove }: { item: ResultItem; focus: boolean; writing: Writing; onRemove: () => void }) {
  const [pending, start] = useTransition();
  const card = useRef<HTMLElement>(null);
  // The newest result is scrolled to, so a person who asked from the panel lands on the Takeaway, the whole card and not only its title.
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
        action={
          <>
            {hasChart && <FullScreenButton name={item.title} className="-mr-1.5 max-md:-my-2.5">{draw}</FullScreenButton>}
            {/* Takes the Takeaway off this page only; nothing saved is touched. */}
            <Button type="button" variant="ghost" size="icon-sm" aria-label="Remove this Takeaway" title="Remove this Takeaway" data-result-remove onClick={onRemove} className={cn("shrink-0 text-muted-foreground max-md:-my-2.5 max-md:size-11 print:hidden", hasChart ? "-ml-1" : "-mr-1.5")}><X aria-hidden className="size-4" /></Button>
          </>
        }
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

/** How long ago a result was asked, in words: the newest is "Just now". */
const whenOf = (i: number) => (i === 0 ? "Just now" : `${i} question${i > 1 ? "s" : ""} ago`);

// An older result folded to one line: its question and strength, as a button that opens it. Taking it off works as on an open card.
function Folded({ item, onOpen, onRemove }: { item: ResultItem; onOpen: () => void; onRemove: () => void }) {
  const { strengthText } = item.done.takeaway;
  return (
    <div className="stock flex items-center gap-1 rounded-[var(--radius-card)] pl-1">
      <Button type="button" variant="ghost" aria-expanded="false" aria-controls={`result-${item.key}-open`} onClick={onOpen} dir="auto" className="h-auto min-h-11 min-w-0 flex-1 justify-start px-2 text-left text-sm font-medium break-words whitespace-normal">{item.title}</Button>
      {strengthText && <span className="shrink-0 rounded-full border border-[var(--border)] px-2 py-0.5 text-xs text-muted-foreground">{strengthText}</span>}
      <Button type="button" variant="ghost" size="icon-sm" aria-label="Remove this Takeaway" title="Remove this Takeaway" data-result-remove onClick={onRemove} className="size-11 shrink-0 text-muted-foreground"><X aria-hidden className="size-4" /></Button>
    </div>
  );
}

/** What can be asked next of a result: the questions the page suggests, and the way back to its own sentence. Pressing loads the sentence; nothing is run. */
function AskNext({ suggestions, onNext, onRedo }: { suggestions: Suggestion[]; onNext: (s: Suggestion) => void; onRedo: () => void }) {
  return (
    <div role="group" aria-label="Ask next" className="flex flex-wrap items-center gap-2">
      {suggestions.length > 0 && <span className="text-xs font-medium text-muted-foreground">Ask next</span>}
      {suggestions.map((s) => <Button key={s.entry} type="button" variant="outline" onClick={() => onNext(s)} className="min-h-11">{s.label}</Button>)}
      <Button type="button" variant="ghost" onClick={onRedo} className="min-h-11 text-muted-foreground">Change the question</Button>
    </div>
  );
}

/** The results as a timeline, newest first (ticket #3175): the newest is open, older ones are folded to a line you can open. Nothing is drawn until there is one. */
export function Results({ items, writing, onRemove, suggest, onNext, onRedo }: { items: ResultItem[]; writing: Writing; onRemove: (item: ResultItem, at: number) => void; /** The follow-up questions for a result (rule-based, from the list the core gave). */ suggest?: (item: ResultItem) => Suggestion[]; onNext?: (item: ResultItem, s: Suggestion) => void; onRedo?: (item: ResultItem) => void }) {
  const box = useRef<HTMLDivElement>(null);
  // Older results the person has opened; the newest is always open.
  const [opened, setOpened] = useState<number[]>([]);
  if (items.length === 0) return null;
  // The focus goes to the Remove button now at the same place (the next card, the previous one for the last), once the list is drawn
  // again (a card that was folded is drawn open when it becomes the newest, so its button is a new one), or to the sentence when none is left.
  const take = (item: ResultItem, i: number) => {
    onRemove(item, i);
    setTimeout(() => {
      const buttons = Array.from(box.current?.querySelectorAll<HTMLElement>("[data-result-remove]") ?? []);
      (buttons[Math.min(i, buttons.length - 1)] ?? document.querySelector<HTMLElement>("[data-sentence] button"))?.focus();
    }, 0);
  };
  const toggle = (key: number) => setOpened((o) => (o.includes(key) ? o.filter((k) => k !== key) : [...o, key]));
  return (
    <div ref={box} className="space-y-3" role="region" aria-label="Results">
      <h2 className="text-sm font-semibold">{items.length === 1 ? "Result" : `Results (the last ${items.length}, newest first)`}</h2>
      <JudgementLine />
      <ol className="space-y-4 border-l border-[var(--border)] pl-4">
        {items.map((item, i) => {
          const open = i === 0 || opened.includes(item.key);
          const suggestions = open ? suggest?.(item) ?? [] : [];
          return (
            <li key={item.key} className="relative space-y-2">
              <span aria-hidden className={cn("absolute top-1.5 -left-[1.4rem] size-2.5 rounded-full border border-[var(--border)]", i === 0 ? "bg-primary" : "bg-card")} />
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <span>{whenOf(i)}</span>
                {i > 0 && open && <Button type="button" variant="ghost" size="sm" aria-expanded="true" aria-controls={`result-${item.key}-open`} onClick={() => toggle(item.key)} className="min-h-11 text-muted-foreground">Fold</Button>}
              </div>
              {open ? (
                <div id={`result-${item.key}-open`} className="space-y-2">
                  {item.asked && <p dir="auto" className="break-words text-sm text-muted-foreground">{item.asked}</p>}
                  <ResultCard item={item} focus={i === 0} writing={writing} onRemove={() => take(item, i)} />
                  {(onNext || onRedo) && <AskNext suggestions={suggestions} onNext={(s) => onNext?.(item, s)} onRedo={() => onRedo?.(item)} />}
                </div>
              ) : <div id={`result-${item.key}-open`}><Folded item={item} onOpen={() => toggle(item.key)} onRemove={() => take(item, i)} /></div>}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
