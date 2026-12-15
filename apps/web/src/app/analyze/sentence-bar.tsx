"use client";
// The sentence bar of the Analyze screen (GLOSSARY: Analysis, Method, Metric, Slot; ticket #3175; the owner chose the Timeline design of
// 2026-12-15): "Show me [what is usual] for [Cost] at [value]" at the foot of the page. The question and the Metric are buttons that open
// their sheets; the options of the question are plain fill-ins; "Work it out" asks the core through the same server action as before
// (`pickerRun`), which checks the plan, the Metrics the person sees and the limits again. The result goes to the page's timeline. Nothing
// here runs by itself: not a suggestion, not a preset, not a change of the sentence.
import { useRef, useState, useTransition } from "react";
import type { EntryView, PickerList } from "@ziffr/core/analysis-picker";
import type { EntryId } from "@ziffr/core/method-picker";
import type { CanvasData } from "@ziffr/core/types";
import type { DropSource } from "@/app/canvas-actions";
import { pickerRun } from "@/app/picker-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { MetricSheet } from "./metric-sheet";
import { chooseFor, keepOn, pickInto, startAnswers, takeOut, titleOf, type Answers } from "./picker-ask";
import { QuestionSheet, LockedHelp } from "./question-sheet";
import type { Done, ResultItem } from "./results";
import { optionName, PHRASES, sentenceText } from "./sentence";

/** A request from the page to put a question into the sentence (a follow-up chip, "Change the question", an example); `nonce` makes the same request count twice. */
export type Ask = { entry: EntryId; metricId?: number | null; settings?: Record<string, string>; nonce: number };
/** Which sheet is open. */
export type Sheet = "question" | "metric" | null;

const EMPTY: Answers = { slots: {}, settings: {} };
const namesIn = (canvas: PickerList["canvas"], ids: number[]) => ids.flatMap((id) => canvas.find((m) => m.id === id)?.name ?? []);
/** How the Metrics of a Slot read in the sentence: one or two by name, more as the first and a count ("Cost +3"). */
export const metricsText = (names: string[]) => (names.length === 0 ? "choose a Metric" : names.length <= 2 ? names.join(" and ") : `${names[0]} +${names.length - 1}`);

// A chip of the sentence: a button that opens the sheet of that part.
function Part({ label, children, onClick, empty }: { label: string; children: React.ReactNode; onClick: () => void; empty?: boolean }) {
  return <Button type="button" variant="outline" aria-label={label} onClick={onClick} dir="auto" className={cn("mx-0.5 h-auto min-h-11 whitespace-normal max-w-full items-center rounded-full border px-3 text-left align-middle font-medium break-words", empty ? "border-dashed border-foreground/40 text-muted-foreground" : "border-primary/40 bg-primary/10 text-primary")}>{children}</Button>;
}

/** The bar. `list` is what the core gave for the Metrics on the canvas (null while it loads). */
export function SentenceBar({ list, failed, data, ids, explained = null, writes, openEntry, ask, sheet, onSheet, onAdd, onClear, onResult }: { list: (PickerList & { key: string }) | null; failed: boolean; data: CanvasData; ids: number[]; /** The Metric the person came for (from a Metric page): named in the sentence while the list is still loading. */ explained?: number | null; writes: boolean; openEntry: EntryId | null; ask: Ask | null; sheet: Sheet; onSheet: (s: Sheet) => void; onAdd: (s: DropSource) => void; onClear: () => void; onResult: (r: Omit<ResultItem, "key">) => void }) {
  const all = list?.groups.flatMap((g) => g.entries) ?? [];
  const usable = (e: EntryView) => e.fit.ok && !e.locked;
  const [chosen, setChosen] = useState<EntryId | null>(openEntry);
  const entryId = chosen ?? (all.find((e) => e.id === "usual" && usable(e)) ?? all.find(usable) ?? all.find((e) => e.id === "usual"))?.id ?? "usual";
  const entry = all.find((e) => e.id === entryId) ?? null;
  // The answers belong to the question. A Metric put on the canvas or taken off changes the list (and its key) but not what the person has
  // chosen: only a Metric that is no longer on the canvas drops out. Another question starts on its own defaults.
  const [held, setHeld] = useState<{ entry: EntryId; answers: Answers } | null>(null);
  const answers = !entry ? EMPTY : held?.entry === entryId ? keepOn(entry, held.answers, new Set(ids)) : startAnswers(entry);
  const setAnswers = (a: Answers) => { setHeld({ entry: entryId, answers: a }); setMessage(null); asked.current++; };
  const [message, setMessage] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const asked = useRef(0);
  // A request from the page is taken once (adjusting state while drawing, so no effect runs late).
  const [taken, setTaken] = useState(ask?.nonce ?? 0);
  if (ask && ask.nonce !== taken && list) {
    setTaken(ask.nonce);
    setChosen(ask.entry);
    const e = all.find((x) => x.id === ask.entry);
    if (e) {
      let a = startAnswers(e);
      if (ask.metricId && e.slots[0]) a = chooseFor(a, e.slots[0].id, [ask.metricId]);
      if (ask.settings) a = { ...a, settings: { ...a.settings, ...ask.settings } };
      setHeld({ entry: ask.entry, answers: a });
    }
    setMessage(null);
  }
  // The canvas as far as the page knows it: the list's Metrics, and any the person put on it a moment ago that the list has not reloaded for.
  const known = list?.canvas ?? [];
  const canvas = [...known, ...ids.filter((id) => !known.some((m) => m.id === id)).flatMap((id) => data.metrics.filter((m) => m.id === id).map((m) => ({ id: m.id, name: m.name, period: m.period })))];
  // A Metric picked in the sheet goes on the canvas (when it is not there yet) and into the question.
  const pick = (s: DropSource) => {
    if (s.type !== "metric") { onAdd(s); return; }
    if (!ids.includes(s.id)) onAdd(s);
    if (entry) setAnswers(pickInto(entry, answers, s.id));
  };
  const slots = (entry?.slots ?? []).filter((s) => !s.optional || (answers.slots[s.id]?.length ?? 0) > 0);
  const cameFor = data.metrics.find((m) => m.id === explained)?.name ?? null;
  const title = entry ? titleOf(entry, answers, canvas) : "";
  const metricNames = slots.flatMap((s) => namesIn(canvas, answers.slots[s.id] ?? []));
  const typed = sentenceText(entryId, metricNames, (entry?.settings ?? []).map((d) => ({ id: d.id, value: answers.settings[d.id] ?? "" })));
  const mayRun = !!entry && usable(entry) && !pending;
  const run = () => {
    if (!entry || !mayRun) return;
    const n = ++asked.current;
    start(async () => {
      const res = await pickerRun({ entry: entry.id, slots: answers.slots, settings: answers.settings });
      // A result for a sentence that has been changed since is not shown.
      if (n !== asked.current) return;
      setMessage(res.ok ? null : res.message);
      if (res.ok) {
        const ofSlots = [...new Set(Object.values(answers.slots).flat())];
        onResult({ entry, title, about: namesIn(canvas, ofSlots), done: res as Done, asked: typed, first: answers.slots[entry.slots[0]?.id ?? ""]?.[0] ?? null, settings: answers.settings });
      }
    });
  };
  const pickQuestion = (id: EntryId) => { setChosen(id); setMessage(null); asked.current++; onSheet(null); };
  return (
    <section aria-label="Ask a question" className="sticky bottom-[calc(3.25rem+1px+env(safe-area-inset-bottom))] z-20 mt-auto md:bottom-3">
      <form onSubmit={(ev) => { ev.preventDefault(); run(); }} className="stock space-y-2 rounded-[var(--radius-card)] border border-[var(--border)] bg-card p-3 shadow-lg">
        <p className="text-base leading-[3rem]" data-sentence>
          <span>Show me</span>{" "}
          <Part label={`Question: ${PHRASES[entryId]}. Change it`} onClick={() => onSheet("question")}>{PHRASES[entryId]}</Part>{" "}
          {slots.length > 0 && <span>for</span>}{" "}
          {slots.map((s, i) => {
            const names = namesIn(canvas, answers.slots[s.id] ?? []);
            const text = metricsText(names);
            return <span key={s.id}>{i > 0 && <span> with </span>}<Part label={`Metric: ${names.join(", ") || "none chosen"}. Change it`} onClick={() => onSheet("metric")} empty={names.length === 0}>{text}</Part>{" "}</span>;
          })}
          {entry === null && (cameFor ? <Part label={`Metric: ${cameFor}. Change it`} onClick={() => onSheet("metric")}>{cameFor}</Part> : <Part label="Metric: none chosen. Change it" onClick={() => onSheet("metric")} empty>choose a Metric</Part>)}
        </p>
        {entry && entry.settings.length > 0 && usable(entry) && (
          <div className="flex flex-wrap gap-3">
            {entry.settings.map((d) => (
              <label key={d.id} className="flex min-w-0 basis-36 flex-1 flex-col gap-0.5 text-xs text-muted-foreground" title={d.hint}>
                <span>{optionName(d.id, d.question)}{(d.kind === "whole" || !d.required) && " (optional)"}</span>
                <Input
                  aria-label={d.question}
                  type={d.kind === "date" ? "date" : d.kind === "whole" ? "number" : "text"}
                  inputMode={d.kind === "whole" ? "numeric" : d.kind === "number" ? "decimal" : undefined}
                  {...(d.kind === "whole" ? { min: d.min, max: d.max, step: 1 } : d.kind === "date" ? { lang: "en-GB", min: "1970-01-01", max: "2100-12-31" } : { autoComplete: "off" })}
                  value={answers.settings[d.id] ?? ""}
                  onChange={(ev) => setAnswers({ ...answers, settings: { ...answers.settings, [d.id]: ev.target.value } })}
                  className="h-11 text-base"
                />
              </label>
            ))}
          </div>
        )}
        {entry && <p className="text-xs text-muted-foreground">{entry.sentence}</p>}
        {entry && !entry.fit.ok && <p role="note" className="text-xs text-foreground/80"><span className="font-medium">Not now.</span> {canvas.length === 0 ? "Choose a Metric first." : entry.fit.reason}</p>}
        {message && <p role="alert" className="text-xs text-destructive">{message}</p>}
        {entry?.locked ? <LockedHelp help={list?.planHelp} /> : <Button type="submit" disabled={!mayRun} className="min-h-11 w-full sm:w-auto">{pending ? "Working it out…" : "Work it out"}</Button>}
      </form>
      <QuestionSheet open={sheet === "question"} onOpenChange={(o) => onSheet(o ? "question" : null)} list={list} failed={failed} writes={writes} onPick={pickQuestion} />
      <MetricSheet open={sheet === "metric"} onOpenChange={(o) => onSheet(o ? "metric" : null)} data={data} ids={ids} list={list} entry={entry} answers={answers} onAnswers={setAnswers} onAdd={pick} onClear={onClear} />
    </section>
  );
}
