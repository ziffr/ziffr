"use client";
// Undo (GLOSSARY: Undo, Submitter): a person takes back their own latest value, from the Metric's page or from the
// answer after Record a value. It is shown only where the core says it works (undo-offer.ts), asks once in plain words,
// and the core checks everything again.
import { useState, useTransition } from "react";
import { Undo2 } from "lucide-react";
import { toast } from "sonner";
import type { UndoOffer } from "@ziffr/core/undo-offer";
import { undoRecordedValue } from "@/app/series-actions";
import { UNEXPECTED, isActionError } from "@/lib/action-error";
import { useConfirm } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

/** What the person reads about the value: the number they sent, or that it was an addition. */
const named = (offer: UndoOffer) => (offer.value === null ? `your latest addition for ${offer.periodLabel}` : `your value ${offer.value} for ${offer.periodLabel}`);

/** The Undo button with its question. `onDone` says what happened where the button stands; without it a toast does. */
export function UndoValue({ offer, onDone }: { offer: UndoOffer; onDone?: (words: string) => void }) {
  const { confirm, dialog } = useConfirm();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const undo = async () => {
    setError(null);
    const yes = await confirm({
      title: `Undo ${named(offer)}?`,
      description: "What was there before comes back. If there was nothing, the period is empty again and still to be sent. Anyone asked to approve or check this value no longer has to. It stays in the period's history, marked as undone.",
      confirmLabel: "Undo the value",
    });
    if (!yes) return;
    start(async () => {
      try {
        const r = await undoRecordedValue(offer.metric, offer.period, offer.recording);
        if (isActionError(r)) return setError(r.error);
        const words = r.empty ? `Undone. ${offer.periodLabel} has no value again.` : `Undone. ${offer.periodLabel} shows what was there before.`;
        if (onDone) onDone(words);
        else toast.success(words);
      } catch {
        setError(UNEXPECTED);
      }
    });
  };
  return (
    <div className="flex flex-col items-start gap-1">
      <Button type="button" variant="outline" className="max-md:h-11" disabled={pending} onClick={undo} aria-label={`Undo ${named(offer)}`}><Undo2 aria-hidden /> {pending ? "Undoing…" : "Undo"}</Button>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {dialog}
    </div>
  );
}

/** One value the person may still undo, as one line. */
function UndoNote({ offer }: { offer: UndoOffer }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--muted)] px-3 py-2 text-sm">
      <span className="min-w-0 break-words">You sent {offer.value === null ? "an addition" : <span className="fig">{offer.value}</span>} for {offer.periodLabel}. You can undo it for 24 hours after sending.</span>
      <UndoValue offer={offer} />
    </li>
  );
}

/** How many notes show at once: after a bulk load the rest wait behind one fold, so the page stays in reach. */
const SHOWN = 2;

/** On a phone: one line, "You sent 12 values · Undo", that opens the list in a bottom sheet so the headline and chart stay in reach. */
function UndoLine({ offers }: { offers: UndoOffer[] }) {
  const one = offers.length === 1;
  return (
    <Sheet>
      <SheetTrigger className="flex min-h-11 w-full items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--muted)] px-3 text-left text-sm max-[400px]:flex-wrap max-[400px]:py-2">
        <span className="min-w-0">{one ? "You sent 1 value" : `You sent ${offers.length} values`} in the last 24 hours</span>
        <span className="inline-flex shrink-0 items-center gap-1 font-medium"><Undo2 className="size-4" aria-hidden /> Undo</span>
      </SheetTrigger>
      <SheetContent short>
        <SheetHeader>
          <SheetTitle>Values you sent</SheetTitle>
          <SheetDescription>You can undo each for 24 hours after sending.</SheetDescription>
        </SheetHeader>
        <ul className="flex max-h-[60dvh] flex-col gap-2 overflow-y-auto p-4 pt-0">
          {offers.map((offer) => <UndoNote key={offer.recording} offer={offer} />)}
        </ul>
      </SheetContent>
    </Sheet>
  );
}

/** The values the person may still undo: one line and a sheet on a phone; from 768 px the first lines, the rest folded under one line (each keeps its own Undo). */
export function UndoNotes({ offers }: { offers: UndoOffer[] }) {
  if (!offers.length) return null;
  const rest = offers.slice(SHOWN);
  return (
    <>
    <div className="mb-3 md:hidden"><UndoLine offers={offers} /></div>
    <div className="mb-4 flex flex-col gap-2 max-md:hidden">
      <ul className="flex flex-col gap-2">
        {offers.slice(0, SHOWN).map((offer) => <UndoNote key={offer.recording} offer={offer} />)}
      </ul>
      {rest.length > 0 && (
        <details className="group">
          <summary className="flex min-h-11 cursor-pointer items-center text-sm text-muted-foreground">{rest.length} more value{rest.length === 1 ? "" : "s"} you sent in the last 24 hours</summary>
          <ul className="mt-2 flex max-h-96 flex-col gap-2 overflow-y-auto">
            {rest.map((offer) => <UndoNote key={offer.recording} offer={offer} />)}
          </ul>
        </details>
      )}
    </div>
    </>
  );
}
