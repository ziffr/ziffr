"use client";
// The Step picker of a check-in (GLOSSARY: Check-in, Rating, Scale, Step; spec 0122): the whole Scale in view, worst to best, with a direction line;
// a card per Step with its tone dot, name and one-line meaning when there are few, a numbered row with the picked number spelled out ("7 of 10")
// when there are many; Not applicable apart, saying it counts as answered and is left out of averages. One radio group, so the arrow keys move
// through it, it posts as a form field of its own, and it works without JavaScript on the form link. Every word is drawn as text.
import type { ScaleView } from "@ziffr/core/scale-view";
import { stepWords } from "@ziffr/core/scale-view";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { TONE_FILL } from "@/components/scale-bar";
import { cn } from "@/lib/utils";

const FOCUS = "has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50";
const PICKED = "has-[[data-checked]]:border-foreground has-[[data-checked]]:bg-muted";

/** The choice of one Step (or Not applicable): `value` is the Step number as text, "" for none, "-1" for Not applicable. */
export function StepPicker({ view, value, onValueChange, name, required, labelledBy }: { view: ScaleView; value: string; onValueChange: (value: string) => void; name?: string; required?: boolean; labelledBy?: string }) {
  const picked = view.steps.find((s) => String(s.value) === value);
  return (
    <div>
      <div aria-hidden="true" className="mb-1.5 flex justify-between gap-2 text-xs font-semibold text-muted-foreground">
        <span>← {view.direction.from}</span>
        <span>{view.direction.to} →</span>
      </div>
      <RadioGroup name={name} value={value} onValueChange={(v) => onValueChange(String(v))} required={required} aria-labelledby={labelledBy} className="gap-2">
        {view.many ? (
          <div className="grid grid-cols-5 gap-1.5 sm:grid-cols-10">
            {view.steps.map((s) => (
              <label key={s.value} className={cn("relative grid min-h-12 cursor-pointer place-items-center rounded-lg border text-base font-semibold", PICKED, FOCUS)}>
                <RadioGroupItem value={String(s.value)} className="sr-only" />
                {s.label}
                <i aria-hidden="true" className={cn("absolute bottom-1 left-1/2 h-[3px] w-[18px] -translate-x-1/2 rounded-sm", TONE_FILL[s.tone])} />
              </label>
            ))}
          </div>
        ) : (
          view.steps.map((s) => (
            <label key={s.value} className={cn("flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-2.5 text-sm", PICKED, FOCUS)}>
              <RadioGroupItem value={String(s.value)} />
              <span aria-hidden="true" className={cn("size-3 shrink-0 rounded-full", TONE_FILL[s.tone])} data-tone={s.tone} />
              <span className="min-w-0 flex-1">
                <span className="block break-words font-semibold">{s.label}</span>
                {s.meaning && <span className="block break-words text-[13px] text-muted-foreground">{s.meaning}</span>}
              </span>
            </label>
          ))
        )}
        {view.notApplicable && (
          <label className={cn("flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-dashed px-3.5 py-2.5 text-sm text-muted-foreground", PICKED, FOCUS)}>
            <RadioGroupItem value={String(view.notApplicable.value)} />
            <span className="min-w-0 flex-1 break-words"><b className="font-semibold text-foreground">{view.notApplicable.label}</b> · counts as answered, left out of averages and trends</span>
          </label>
        )}
      </RadioGroup>
      {view.many && (
        <div aria-hidden="true" className="mt-1.5 flex justify-between gap-2 text-xs text-muted-foreground">
          <span className="min-w-0 break-words">{view.ends.worst}</span>
          <span className="min-w-0 break-words text-right">{view.ends.best}</span>
        </div>
      )}
      <p role="status" className="mt-2.5 flex min-h-10 items-center gap-2 text-sm">
        {picked ? (
          <>
            <span aria-hidden="true" className={cn("size-3 shrink-0 rounded-full", TONE_FILL[picked.tone])} />
            <span className="break-words"><b className="font-semibold">{stepWords(view, picked)}</b>{!view.many && picked.meaning ? ` · ${picked.meaning}` : ""}</span>
          </>
        ) : value === String(view.notApplicable?.value) ? (
          <span>Not applicable. This period counts as answered and is left out of averages.</span>
        ) : (
          <span className="text-muted-foreground">Pick the Step that fits best.</span>
        )}
      </p>
    </div>
  );
}

/** "Latest check-in, <period>: <Step>", and the note of that check-in when there is one: the answer to compare with, before choosing. `last.period` is already in words;
 * Not applicable is said as such. `last.note` is one untrusted sentence the server already checked may be shown here; it is drawn as text, in quotes. */
export function LastCheckIn({ view, last }: { view: ScaleView; last: { period: string; value: number; note?: string | null } }) {
  const s = view.steps.find((x) => x.value === last.value);
  const tone = s?.tone ?? "neutral";
  return (
    <p className="rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground" data-testid="last-check-in">
      Latest check-in, {last.period}:{" "}
      {s && <span aria-hidden="true" className={cn("mr-1 inline-block size-2.5 rounded-full align-baseline", TONE_FILL[tone])} data-tone={tone} />}
      <b className="font-semibold text-foreground">{s ? stepWords(view, s) : view.notApplicable && last.value === view.notApplicable.value ? view.notApplicable.label : String(last.value)}</b>
      {last.note ? <span className="ml-1 break-words" data-testid="last-check-in-note">&ldquo;{last.note}&rdquo;</span> : null}
    </p>
  );
}
