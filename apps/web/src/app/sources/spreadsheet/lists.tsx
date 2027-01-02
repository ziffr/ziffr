// What the screen asks about several numbers at once (spec 0147; GLOSSARY: Spreadsheet Source, Place in a file): where each one
// is, and which one a name in the file means.
import Link from "next/link";
import type { CellAddress, Place } from "@ziffr/core/spreadsheet-source";
import { PHONE_BUTTON } from "@/app/setup/phone";
import { Button } from "@/components/ui/button";
import { CARD, type ScreenMetric } from "./shared";

/** A name on the file's `Ziffr` tab that fits more than one Metric. */
export type Question = { name: string; at: CellAddress; ids: number[] };

/** One question per unclear name, and the names that are left out. */
export function NameQuestions({ questions, unknown, nameOf, onChoose }: {
  questions: Question[]; unknown: string[]; nameOf: (id: number) => string; onChoose: (question: Question, metricId: number) => void;
}) {
  return (
    <>
      {questions.map((q) => (
        <div key={q.name} className={CARD} data-testid="spreadsheet-name-question" data-name={q.name}>
          <p className="font-medium [overflow-wrap:anywhere]">Which number is “{q.name}” in your file?</p>
          <div className="flex flex-wrap gap-2">
            {q.ids.map((id, i) => (
              <Button key={id} type="button" variant="outline" className={PHONE_BUTTON} data-testid="spreadsheet-name-choice" data-metric={id} onClick={() => onChoose(q, id)}>
                {nameOf(id)} ({i + 1} of {q.ids.length})
              </Button>
            ))}
          </div>
          <p className="text-sm text-muted-foreground">We ask once and remember your answer. <Link href="/metrics" className="underline">See your Metrics</Link> if you are not sure which is which.</p>
        </div>
      ))}
      {unknown.length > 0 && (
        <p className="text-sm [overflow-wrap:anywhere]">These names on your Ziffr tab are not numbers you can send, so we leave them out: {unknown.join(", ")}.</p>
      )}
    </>
  );
}

/** Every Metric the file may feed, with what was found for it, and the way to the check. */
export function MetricList({ metrics, places, drafts, busy, onLook, onShow, onCheck }: {
  metrics: ScreenMetric[]; places: Place[]; drafts: Map<number, CellAddress>; busy: boolean; onLook: (id: number) => void; onShow: (id: number) => void; onCheck: () => void;
}) {
  return (
    <>
      <div className={CARD}>
        <h2 className="text-lg font-semibold">Where are your numbers?</h2>
        <p className="text-sm">Check what we found, or show us the cell. You only do this once.</p>
        <ul className="flex flex-col gap-2">
          {metrics.map((m) => {
            const confirmed = places.some((p) => p.metricId === m.id);
            const state = confirmed ? "confirmed" : drafts.has(m.id) ? "suggested" : "open";
            return (
              <li key={m.id} data-testid="spreadsheet-metric" data-metric={m.id} data-state={state} className="flex flex-wrap items-center gap-2 border-b border-border pb-2 last:border-0 last:pb-0">
                <span className="min-w-0 flex-1 basis-40">
                  <span className="block font-medium [overflow-wrap:anywhere]">{m.name}</span>
                  <span className="text-sm text-muted-foreground">{confirmed ? "Done" : state === "suggested" ? "We think we found it" : "Not shown yet"}</span>
                </span>
                {state === "suggested" && (
                  <Button type="button" className="h-11" data-testid="spreadsheet-confirm" aria-label={`Look at what we found for ${m.name}`} onClick={() => onLook(m.id)}>Look</Button>
                )}
                <Button type="button" variant="outline" className="h-11" data-testid="spreadsheet-pick" aria-label={`Show where ${m.name} is`} onClick={() => onShow(m.id)}>{confirmed ? "Change" : "Show where"}</Button>
              </li>
            );
          })}
        </ul>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button type="button" className={PHONE_BUTTON} data-testid="spreadsheet-check" disabled={busy || places.length === 0} onClick={onCheck}>Check the values</Button>
      </div>
    </>
  );
}
