"use client";
// Record a value from the Metric's page (GLOSSARY: Submitter, In-period Aggregation, Lock, Approval, Breakdown; ticket #521):
// the page's one main action for someone who submits the Metric. The form goes through the same intake as their form
// link, so the Metric's rule, Locks, Workflow and Retention apply, and what comes back is the intake's own words. The
// core checks again who may record; this only asks for the number. A slide-over (docs/specs/0036-app-layout.md).
import { NativeSelect } from "@/components/ui/native-select";
import { useState, useTransition, type ReactNode } from "react";
import { Plus } from "lucide-react";
import { recordValue, recordCheckIn } from "@/app/series-actions";
import { LastCheckIn, StepPicker } from "@/components/step-picker";
import { scaleView } from "@ziffr/core/scale-view";
import { AnswerBox, ValueEntry, sendValue, type Answer } from "./value-entry";
import { UndoValue } from "./undo-value-button";
import { AskedNote } from "@/components/asked-note";
import type { RecordingOffer } from "@ziffr/core/record-own-value";
import { TuckedNote } from "@/components/value-note-tuck";
import { Button, buttonVariants } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

/** What the page hands the form for a Rating (GLOSSARY: Check-in, Step): the question with the Steps in the Scale's order (Not applicable last), or the words
 * that say why none is asked, where the plan has lapsed (the form says so instead of going missing). Only a person who submits the Metric is given it. */
export type RecordOffer = RecordingOffer & { checkIn?: CheckInOffer | { unavailable: string } };

/** The check-in a Rating asks: the Steps, the Metric's Polarity (which end is better) and the latest Step on record (what the person answers relative to). */
export type CheckInOffer = { question: string; steps: { label: string; value: number }[]; polarity?: string; last?: { period: string; value: number; note?: string | null } | null };

/** The words of a correction: where the values come from, what might be wrong, the two field names and what happens next time. */
export type ByHand = { from: string; wrong: string; period: string; value: string; note?: string };

/** The Record a value button with its form; for a Rating the button says Check in. */
export function RecordValue(props: { offer: RecordOffer; /** An outline button, where the page already has its filled one (the empty line under the figures). */ quiet?: boolean; /** Fills its row, as in the list's slide-over. */ wide?: boolean; label?: string; /** Called when the form is closed, whether or not a value was recorded. */ onClose?: () => void }) {
  const { offer, wide } = props;
  if (!offer.also?.length) return <RecordButton {...props} />;
  // Standing in for several people: one button each, and each records under that person.
  return (
    <span className={wide ? "flex w-full flex-col gap-2" : "inline-flex flex-wrap gap-2"}>
      {[offer, ...offer.also].map((o) => <RecordButton key={o.forWhom?.token} {...props} offer={o} />)}
    </span>
  );
}

/** The words of the button for an offer that records for someone else, or null. */
export const forWhomLabel = (offer: RecordOffer): string | null => offer.forWhom ? `${offer.checkIn ? "Check in" : "Record"} for ${offer.forWhom.name}` : null;

/** One button with its slide-over. */
function RecordButton({ offer, wide, quiet, label, onClose }: Parameters<typeof RecordValue>[0]) {
  const [open, setOpen] = useState(false);
  return (
    <RecordSheet offer={offer} open={open} onOpenChange={(next) => { setOpen(next); if (!next) onClose?.(); }}>
      <SheetTrigger className={buttonVariants({ variant: quiet ? "outline" : "default", className: wide ? "w-full" : "max-md:h-11" })}><Plus aria-hidden /> {forWhomLabel(offer) ?? label ?? (offer.checkIn ? "Check in" : "Record a value")}</SheetTrigger>
    </RecordSheet>
  );
}

/** The slide-over with the form, for a button of its own (`children`) or one that lives elsewhere and sets `open`. */
export function RecordSheet({ offer, open, onOpenChange, hand, children }: { offer: RecordOffer; open: boolean; onOpenChange: (open: boolean) => void; /** Set where the values normally come by themselves: the form is then a correction. */ hand?: ByHand; children?: ReactNode }) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      {children}
      <SheetContent>
        <SheetHeader><SheetTitle>{hand ? "Correct a value by hand" : <>{offer.checkIn ? "Check in on" : "Record a value for"} {offer.name}{offer.forWhom && `, standing in for ${offer.forWhom.name}`}</>}</SheetTitle><SheetDescription>{hand ? `This Metric normally takes its values from ${hand.from}. Type a value only if ${hand.wrong} is wrong or late.` : <>Goes the way a value sent by your form link does: {offer.rule.toLowerCase()}, and the Metric&apos;s checks and approvals apply.</>}</SheetDescription></SheetHeader>
        <div className="flex flex-col gap-3 overflow-y-auto px-4 pb-4">{offer.checkIn && "unavailable" in offer.checkIn ? <p role="status" className="rounded-lg border bg-muted px-3 py-2 text-sm">{offer.checkIn.unavailable}</p> : offer.checkIn ? <CheckInForm offer={offer} checkIn={offer.checkIn} /> : <RecordForm offer={offer} hand={hand} onCancel={() => onOpenChange(false)} />}</div>
      </SheetContent>
    </Sheet>
  );
}

/** The period list of both forms, with what the picked period already holds (`has`, in words): an answered period is shown, never replaced unseen. */
function PeriodPick({ offer, period, onPick, has, label = "Period" }: { offer: RecordingOffer; period: string; onPick: (start: string) => void; has: string | null; label?: string }) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block font-medium">{label}</span>
      <NativeSelect value={period} onChange={(e) => onPick(e.target.value)} className="w-full">
        {offer.periods.map((p) => <option key={p.start} value={p.start}>{p.label}{p.start === offer.current ? ", now" : ""}{p.start === offer.asked ? ", asked for" : ""}</option>)}
      </NativeSelect>
      {has !== null && <span className="mt-1 block text-xs text-muted-foreground">Already has <span className="fig">{has}</span>.</span>}
    </label>
  );
}

/** A Rating's check-in (spec 0122): the period, one Step of the Scale and the note, sent together as the period's value. The core checks the plan, who submits
 * and that the number is a Step; an answered period shows what it holds and the rule above says what a second answer does, so nothing is replaced unseen. */
function CheckInForm({ offer, checkIn }: { offer: RecordingOffer; checkIn: CheckInOffer }) {
  const [step, setStep] = useState("");
  const view = scaleView(checkIn.steps, checkIn.polarity ?? "higher");
  const f = useRecordingForm(offer);
  const has = f.chosen.has === null ? null : (checkIn.steps.find((st) => String(st.value) === f.chosen.has)?.label ?? f.chosen.has);
  return (
    <form className="flex flex-col gap-4" onSubmit={f.submit((period, note) => recordCheckIn(offer.metricId, { step: Number(step), period, ...(note ? { note } : {}), ...(offer.forWhom ? { forToken: offer.forWhom.token } : {}) }), () => setStep(""))}>
      <FormHead f={f} offer={offer} has={has} />
      {checkIn.last && <LastCheckIn view={view} last={checkIn.last} />}
      <fieldset>
        <legend id="check-in-question" className="mb-1 text-sm font-medium">{checkIn.question}</legend>
        <StepPicker view={view} value={step} onValueChange={setStep} labelledBy="check-in-question" />
      </fieldset>
      {offer.notes && <TuckedNote value={f.note} onChange={f.setNote} />}
      <Button type="submit" size="lg" disabled={f.pending || step === ""}>{f.pending ? "Recording…" : "Check in"}</Button>
    </form>
  );
}

/** What both forms share: the period (the oldest they were asked for and still owe, else the current one), the note, the answer to the last try and the send. */
function useRecordingForm(offer: RecordingOffer) {
  const [period, setPeriod] = useState(offer.asked ?? offer.current);
  const [note, setNote] = useState("");
  const [answer, setAnswer] = useState<Answer>(null);
  const [pending, start] = useTransition();
  const chosen = offer.periods.find((p) => p.start === period)!;
  /** The submit handler: sends, and on success empties what the form holds (the note stays where it was not saved). */
  const submit = (send: (period: string, note: string) => Promise<NonNullable<Answer> | { error: string }>, cleared: () => void, before?: (form: HTMLFormElement) => void) => (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    before?.(e.currentTarget);
    start(async () => {
      const r = await sendValue(() => send(period, note));
      if (r?.ok) { cleared(); if (!r.noteKept) setNote(""); }
      setAnswer(r);
    });
  };
  return { period, pick: (p: string) => { setPeriod(p); setAnswer(null); }, note, setNote, answer, setAnswer, pending, chosen, submit };
}

/** The answer to the last try, the way to take the value back, and the period list. */
function FormHead({ f, offer, has, label }: { f: ReturnType<typeof useRecordingForm>; offer: RecordingOffer; has: string | null; label?: string }) {
  return (
    <>
      <AnswerBox answer={f.answer} />
      {f.answer?.undo && <UndoValue key={f.answer.undo.recording} offer={f.answer.undo} onDone={(words) => f.setAnswer({ ok: true, detail: words })} />}
      <PeriodPick offer={offer} period={f.period} onPick={f.pick} has={has} label={label} />
    </>
  );
}

/** The period, the value, an optional Breakdown and note, and the answer to the last try. */
function RecordForm({ offer, hand, onCancel }: { offer: RecordingOffer; hand?: ByHand; onCancel: () => void }) {
  const [value, setValue] = useState("");
  const [breakdown, setBreakdown] = useState(false);
  const f = useRecordingForm(offer);
  // The Breakdown's rows are read from the form when it is sent.
  let rows = "";
  return (
    <form className="flex flex-col gap-4" onSubmit={f.submit((period, note) => recordValue(offer.metricId, { value, breakdown: rows, period, ...(note ? { note } : {}), ...(offer.forWhom ? { forToken: offer.forWhom.token } : {}) }), () => { setValue(""); setBreakdown(false); }, (form) => { rows = String(new FormData(form).get("breakdown") ?? ""); })}>
      <FormHead f={f} offer={offer} has={f.chosen.has} label={hand?.period} />
      {f.answer?.ask && <AskedNote key={f.answer.ask} code={f.answer.ask} redraw />}
      {/* While the question stands the form's own note field gives way, until a further number is typed. */}
      <ValueEntry value={value} setValue={setValue} breakdown={breakdown} setBreakdown={setBreakdown} placeholder={offer.placeholder} numberStyle={offer.numberStyle} label={hand?.value} note={offer.notes && (!f.answer?.ask || value) ? { words: f.note, setWords: f.setNote } : undefined} />
      {hand?.note && <p className="text-sm text-muted-foreground">{hand.note}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="lg" className={hand ? undefined : "flex-1"} disabled={f.pending}>{f.pending ? "Recording…" : hand ? "Save this value" : "Record the value"}</Button>
        {hand && <Button type="button" size="lg" variant="outline" onClick={onCancel}>Cancel</Button>}
      </div>
    </form>
  );
}
