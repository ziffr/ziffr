"use client";
// Record a value from the Metric's page (GLOSSARY: Submitter, In-period Aggregation, Lock, Approval, Breakdown; ticket #521):
// the page's one main action for someone who submits the Metric. The form goes through the same intake as their form
// link, so the Metric's rule, Locks, Workflow and Retention apply, and what comes back is the intake's own words. The
// core checks again who may record; this only asks for the number. A slide-over (docs/specs/0036-app-layout.md).
import { NativeSelect } from "@/components/ui/native-select";
import { useState, useTransition, type ReactNode } from "react";
import { Plus } from "lucide-react";
import { recordValue } from "@/app/series-actions";
import { AnswerBox, ValueEntry, sendValue, type Answer } from "./value-entry";
import { UndoValue } from "./undo-value-button";
import { AskedNote } from "@/components/asked-note";
import type { RecordingOffer } from "@ziffr/core/record-own-value";
import { Button, buttonVariants } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

/** The Record a value button with its form. */
export function RecordValue({ offer, wide, quiet, label = "Record a value", onClose }: { offer: RecordingOffer; /** An outline button, where the page already has its filled one (the empty line under the figures). */ quiet?: boolean; /** Fills its row, as in the list's slide-over. */ wide?: boolean; label?: string; /** Called when the form is closed, whether or not a value was recorded. */ onClose?: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <RecordSheet offer={offer} open={open} onOpenChange={(next) => { setOpen(next); if (!next) onClose?.(); }}>
      <SheetTrigger className={buttonVariants({ variant: quiet ? "outline" : "default", className: wide ? "w-full" : "max-md:h-11" })}><Plus aria-hidden /> {label}</SheetTrigger>
    </RecordSheet>
  );
}

/** The slide-over with the form, for a button of its own (`children`) or one that lives elsewhere and sets `open`. */
export function RecordSheet({ offer, open, onOpenChange, children }: { offer: RecordingOffer; open: boolean; onOpenChange: (open: boolean) => void; children?: ReactNode }) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      {children}
      <SheetContent>
        <SheetHeader><SheetTitle>Record a value for {offer.name}</SheetTitle><SheetDescription>Goes the way a value sent by your form link does: {offer.rule.toLowerCase()}, and the Metric&apos;s checks and approvals apply.</SheetDescription></SheetHeader>
        <div className="flex flex-col gap-3 overflow-y-auto px-4 pb-4"><RecordForm offer={offer} /></div>
      </SheetContent>
    </Sheet>
  );
}

/** The period, the value, an optional Breakdown and note, and the answer to the last try. */
function RecordForm({ offer }: { offer: RecordingOffer }) {
  // The oldest period they were asked for and still owe, else the current one.
  const [period, setPeriod] = useState(offer.asked ?? offer.periods[0].start);
  const [value, setValue] = useState("");
  const [breakdown, setBreakdown] = useState(false);
  const [note, setNote] = useState("");
  const [answer, setAnswer] = useState<Answer>(null);
  const [pending, start] = useTransition();
  const chosen = offer.periods.find((p) => p.start === period)!;
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        start(async () => {
          const r = await sendValue(() => recordValue(offer.metricId, { value, breakdown: String(data.get("breakdown") ?? ""), period, ...(note ? { note } : {}) }));
          setAnswer(r);
          if (r?.ok) { setValue(""); setBreakdown(false); if (!r.noteKept) setNote(""); }
        });
      }}
    >
      <AnswerBox answer={answer} />
      {answer?.undo && <UndoValue key={answer.undo.recording} offer={answer.undo} onDone={(words) => setAnswer({ ok: true, detail: words })} />}
      <label className="block text-sm">
        <span className="mb-1 block font-medium">Period</span>
        <NativeSelect value={period} onChange={(e) => { setPeriod(e.target.value); setAnswer(null); }} className="w-full">
          {offer.periods.map((p, i) => <option key={p.start} value={p.start}>{p.label}{i === 0 ? ", now" : ""}{p.start === offer.asked ? ", asked for" : ""}</option>)}
        </NativeSelect>
        {chosen.has !== null && <span className="mt-1 block text-xs text-muted-foreground">Already has <span className="fig">{chosen.has}</span>.</span>}
      </label>
      {answer?.ask && <AskedNote key={answer.ask} code={answer.ask} redraw />}
      {/* While the question stands the form's own note field gives way, until a further number is typed. */}
      <ValueEntry value={value} setValue={setValue} breakdown={breakdown} setBreakdown={setBreakdown} placeholder={offer.placeholder} numberStyle={offer.numberStyle} note={offer.notes && (!answer?.ask || value) ? { words: note, setWords: setNote } : undefined} />
      <Button type="submit" size="lg" disabled={pending}>{pending ? "Recording…" : "Record the value"}</Button>
    </form>
  );
}
