"use client";
// The sheet of Metrics of the Analyze screen (GLOSSARY: Analysis Canvas, Metric, Pool, Slot; ticket #3175): opened from the Metric part of the
// sentence. At the top the question's own Slots ("Which Metric do you want to look at?"), asked through the same lists as before, over the
// Metrics on the canvas; below them the Pool, to put another Metric on the canvas, which then shows in those lists. Only what the page holds of
// the person is shown: their canvas data. Choosing here changes the sentence only; nothing is run.
import { Trash2, X } from "lucide-react";
import type { CanvasData } from "@ziffr/core/types";
import type { EntryView, PickerList } from "@ziffr/core/analysis-picker";
import type { DropSource } from "@/app/canvas-actions";
import { SeriesProvider, useCanvasSeries } from "@/canvas/series-store";
import { Pool } from "@/components/pool";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { chooseFor, SlotQuestion, takeOut, type Answers } from "./picker-ask";

// The Pool with a store of its own for the series its Previews draw: a sheet stands outside the page's.
function AddMetric({ data: sent, ids, onAdd }: { data: CanvasData; ids: number[]; onAdd: (s: DropSource) => void }) {
  const { data, ensure } = useCanvasSeries(sent);
  return <SeriesProvider ensure={ensure}><Pool data={data} saved={[]} metricsOnly onAdd={onAdd} inPanel={{ added: ids, drag: false }} /></SeriesProvider>;
}

/** The sheet: the Slots of the chosen question, the Pool to add a Metric, and a way to take every Metric off the canvas. */
export function MetricSheet({ open, onOpenChange, data, ids, list, entry, answers, onAnswers, onAdd, onClear }: { open: boolean; onOpenChange: (open: boolean) => void; data: CanvasData; ids: number[]; list: PickerList | null; entry: EntryView | null; answers: Answers; onAnswers: (a: Answers) => void; onAdd: (s: DropSource) => void; onClear: () => void }) {
  const canvas = list?.canvas ?? [];
  // The Metrics that are in the question now, each one to take out again; the rows below say "Added" for these, and "+" puts a Metric into the question.
  const inQuestion = [...new Set(Object.values(answers.slots).flat())];
  const nameOf = (id: number) => data.metrics.find((m) => m.id === id)?.name ?? canvas.find((m) => m.id === id)?.name ?? "";
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="mx-auto w-full max-w-xl overflow-y-auto sm:rounded-[var(--radius-card)] sm:border sm:bottom-4">
        <SheetHeader>
          <SheetTitle>Choose a Metric</SheetTitle>
          <SheetDescription>Pick from the Metrics you have added, or add another one below.</SheetDescription>
        </SheetHeader>
        <div className="space-y-4 px-4 pb-4">
          {inQuestion.length > 0 && (
            <ul aria-label="In the question" className="flex flex-wrap gap-2">
              {inQuestion.map((id) => (
                <li key={id} className="flex min-h-11 max-w-full items-center gap-1 rounded-full border border-primary/40 bg-primary/10 pl-3 text-sm font-medium text-primary">
                  <span dir="auto" className="break-words">{nameOf(id)}</span>
                  <Button type="button" variant="ghost" size="icon-sm" aria-label={`Take ${nameOf(id)} out of the question`} onClick={() => onAnswers(takeOut(answers, id))} className="size-11 rounded-full text-primary"><X aria-hidden /></Button>
                </li>
              ))}
            </ul>
          )}
          {entry && canvas.length > 0 && (
            <div className="grid gap-3">
              {entry.slots.map((s) => (
                <SlotQuestion key={s.id} slot={s} canvas={s.many ? canvas.filter((m) => !Object.entries(answers.slots).some(([k, v]) => k !== s.id && v.includes(m.id))) : canvas} chosen={answers.slots[s.id] ?? []} onChange={(picked) => onAnswers(chooseFor(answers, s.id, picked))} />
              ))}
            </div>
          )}
          <section aria-label="Add a Metric" className="space-y-2">
            <h3 className="text-xs font-semibold text-muted-foreground">Add a Metric</h3>
            <AddMetric data={data} ids={inQuestion} onAdd={onAdd} />
          </section>
          <div className="flex flex-wrap gap-2 border-t border-[var(--border)] pt-3">
            <Button type="button" onClick={() => onOpenChange(false)} className="min-h-11">Done</Button>
            {ids.length > 0 && <Button type="button" variant="ghost" onClick={onClear} className="min-h-11 text-muted-foreground"><Trash2 aria-hidden /> Take all Metrics off</Button>}
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
