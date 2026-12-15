"use client";
// The Analyze page (GLOSSARY: Analysis Canvas, Pool, Method; tickets #988 and #3175, the Timeline design the owner chose on 2026-12-15):
// one column. The results are a timeline, newest first and open, older ones folded; at the foot a sentence ("Show me ... for ...")
// whose question and Metric open sheets. The Metrics of the sentence are the Metrics on the Analysis Canvas, which the server keeps
// (the demo keeps them on the page). Nothing runs except "Work it out", and a Method that is left out says so in the list.
import { useEffect, useOptimistic, useState, useTransition } from "react";
import { SeriesProvider, useCanvasSeries } from "@/canvas/series-store";
import { canvasAdd, canvasSet, type DropSource } from "@/app/canvas-actions";
import { Button } from "@/components/ui/button";
import { told } from "@/lib/action-toast";
import { usePanel } from "@/lib/panel-param";
import type { CanvasData } from "@ziffr/core/types";
import { explainedOf } from "@ziffr/core/canvas-roles";
import { SentenceBar, type Ask, type Sheet } from "./sentence-bar";
import { askNext } from "./sentence";
import { usePickerList } from "./use-picker-list";
import { Results, useResults } from "./results";
import { useExample } from "./use-example";
import type { Example } from "./example";
import type { HeadsUpOnCanvas } from "@ziffr/core/heads-up-canvas";

type AnalyzeProps = { data: CanvasData; onCanvas: number[]; /** Offered Metrics on the canvas whose Offer still serves them (spec 0088 ticket 9): the picker asks about them as well; they are drawn in the strip, not on the board. */ offeredIds?: number[]; explained?: number | null; /** Open the sheet of questions from the start (sent from a Metric page). */ open?: boolean; demo?: boolean; /** An Owner or Admin: the list ends with the way to write a Method of one's own. */ writes?: boolean; /** The Heads-up the person came to look at: its question is chosen and its answer shown. */ headsUp?: HeadsUpOnCanvas | null };

/** The Analysis Canvas. The page sends the series of what is on it; an analysis of another Metric fetches its own
 * (ticket #125). */
export function AnalyzeScreen(props: AnalyzeProps) {
  const { data, ensure } = useCanvasSeries(props.data);
  return <SeriesProvider ensure={ensure}><AnalyzeCanvas {...props} data={data} /></SeriesProvider>;
}

const sameIds = (a: number[], b: number[]) => a.length === b.length && b.every((id) => a.includes(id));

// Outside the demo the canvas is the person's own and kept between visits: the server holds it and the page sends it again after each
// change. The demo saves nothing (GLOSSARY: Demo Mode) and its database refuses every write, so there the canvas lives on this page
// only, until the visitor leaves it (#827).
// A change is drawn at once and saved behind it, so the next pick never waits (#2838). Each change is said as a step from what is
// shown (not as a whole list), so several that are still on their way add up; Next sends the saves one at a time, in the order made.
// A save that is refused says so and the canvas goes back to what the server holds. The drawn canvas is a promise only: what is read
// and saved is decided by the core, and a Metric the page has no data for is not drawn.
type Canvas = { ids: number[]; mark: number | null };
type Step = (canvas: Canvas) => Canvas;

function useCanvasState({ onCanvas, explained = null, demo = false }: AnalyzeProps) {
  const [, start] = useTransition();
  const [kept, setKept] = useState<Canvas>({ ids: onCanvas, mark: explained });
  const [sent, expect] = useOptimistic<Canvas, Step>({ ids: onCanvas, mark: explained }, (canvas, step) => step(canvas));
  const { ids, mark } = demo ? kept : sent;
  const change = (step: Step, save: () => Promise<unknown>) => {
    if (demo) { setKept(step); return Promise.resolve(true); }
    return new Promise<boolean>((done) => start(async () => { expect(step); done(!told(await save())); }));
  };
  return { ids, mark, change };
}

function AnalyzeCanvas(props: AnalyzeProps) {
  const { data, open = false, writes = false, offeredIds = [] } = props;
  const { ids, mark, change } = useCanvasState(props);
  const [urlOpen, setUrl] = usePanel("methods");
  const [sheet, setSheet] = useState<Sheet>(open || urlOpen ? "question" : null);
  // What the person came with is kept for this visit: the address loses it below, and the next answer from the server no longer has it.
  const [cameFor] = useState(props.headsUp ?? null);
  const [ask, setAsk] = useState<Ask | null>(cameFor?.entry ? { entry: cameFor.entry, nonce: 1 } : null);
  const { items: results, add: addAnswer, remove: removeAnswer, clear: clearAnswers } = useResults(cameFor?.answer ? [{ ...cameFor.answer, key: 0 }] : []);
  // The Metric to explain is its own mark, not the leftmost: the order of the Metrics never changes it.
  const explainedId = explainedOf(ids, mark);
  const inOrder = ids.map((id) => data.metrics.find((m) => m.id === id)!).filter(Boolean);
  const example = useExample(data, inOrder.length === 0);
  const pickIds = [...ids, ...offeredIds.filter((i) => !ids.includes(i))];
  const { list, failed } = usePickerList(pickIds, explainedId);
  const drop = (s: DropSource | null) => { if (s?.type === "metric" && !ids.includes(s.id)) void change((c) => ({ ids: c.ids.includes(s.id) ? c.ids : [...c.ids, s.id], mark: c.mark }), () => canvasAdd([s.id])); };
  const clear = () => { clearAnswers(); void change(() => ({ ids: [], mark: null }), () => canvasSet([])); };
  const nonce = (a: Omit<Ask, "nonce">) => setAsk((o) => ({ ...a, nonce: (o?.nonce ?? 0) + 1 }));

  // The example: its Metrics go on the canvas with the one to explain marked, and once they are there the question is put in the sentence
  // (put sooner, the list would be fitted to the canvas as it was). It is not run.
  const [after, setAfter] = useState<Example | null>(null);
  const tryExample = async (e: Example) => { if (await change(() => ({ ids: e.ids, mark: e.explains }), () => canvasSet(e.ids, e.explains))) setAfter(e); };
  if (after && sameIds(ids, after.ids)) { setAfter(null); nonce({ entry: after.entry, metricId: after.explains }); }

  // `?headsup=` is used once: left in the address, every change to the canvas would draw the page with it again and put back what was
  // just taken off.
  useEffect(() => {
    const url = new URL(window.location.href);
    if (!url.searchParams.has("headsup")) return;
    url.searchParams.delete("headsup");
    window.history.replaceState(null, "", url);
  }, []);
  // The address says when the questions are open (`?panel=methods`), so that list has a link of its own.
  useEffect(() => { setUrl(sheet === "question"); }, [sheet, setUrl]);

  // A question put in the sentence for a result's Metric; the empty page's examples start from the page's example Metrics.
  const startWith = (entry: Ask["entry"], metricId?: number | null) => { if (ids.length === 0 && example) void tryExample({ ...example, entry }); else nonce({ entry, metricId }); };
  return (
    <div className="mx-auto flex min-h-[60vh] w-full max-w-3xl flex-col gap-4">
      {/* Why the person is here, in the Heads-up's own words: the question looks at all the values, not only at what was new. */}
      {cameFor && results.length > 0 && <p dir="auto" className="break-words text-sm text-muted-foreground">Your Heads-up: {cameFor.sentence}</p>}
      <Results items={results} writing={{ style: data.numberStyle, yearStart: data.yearStart }} onRemove={removeAnswer} suggest={(r) => askNext(list, { entry: r.entry.id, metricId: r.first ?? null })} onNext={(_, s) => nonce({ entry: s.entry, metricId: s.metricId })} onRedo={(r) => nonce({ entry: r.entry.id, metricId: r.first ?? null, settings: r.settings })} />
      {results.length === 0 && <Empty hasMetrics={ids.length > 0} example={example} onTry={() => example && void tryExample(example)} onAsk={startWith} onChoose={() => setSheet(ids.length === 0 ? "metric" : "question")} />}
      <SentenceBar list={list} failed={failed} data={data} ids={pickIds} explained={explainedId} writes={writes} openEntry={cameFor?.entry ?? null} ask={ask} sheet={sheet} onSheet={setSheet} onAdd={drop} onClear={clear} onResult={addAnswer} />
    </div>
  );
}

// Three example questions to start from; each only fills the sentence, and "Work it out" is still the person's to press.
const STARTERS: { entry: Example["entry"]; label: string }[] = [
  { entry: "usual", label: "What is usual for a Metric?" },
  { entry: "forecast", label: "Where is a Metric heading?" },
  { entry: "reach-target", label: "Will a Metric reach its Target?" },
];

// The empty timeline: friendly, with what to do and three questions to start from (and the ready-made example when there is one).
function Empty({ hasMetrics, example, onTry, onAsk, onChoose }: { hasMetrics: boolean; example: Example | null; onTry: () => void; onAsk: (entry: Example["entry"]) => void; onChoose: () => void }) {
  return (
    <section aria-label="Nothing asked yet" className="stock space-y-3 rounded-[var(--radius-card)] border border-dashed border-[var(--border)] p-4 text-sm">
      <p className="font-medium">Nothing asked yet.</p>
      <p className="text-muted-foreground">{hasMetrics ? "Set the sentence at the bottom and choose Work it out. Results collect here, newest on top." : "Choose a Metric in the sentence at the bottom, then choose Work it out. Results collect here, newest on top."}</p>
      <div className="flex flex-wrap gap-2">
        {STARTERS.map((s) => <Button key={s.entry} type="button" variant="outline" onClick={() => onAsk(s.entry)} className="min-h-11">{s.label}</Button>)}
        {example && <Button type="button" variant="outline" onClick={onTry} className="min-h-11">See an example</Button>}
        {!hasMetrics && !example && <Button type="button" onClick={onChoose} className="min-h-11">Choose a Metric</Button>}
      </div>
    </section>
  );
}
