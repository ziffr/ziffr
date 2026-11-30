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

/** The values the person may still undo, one line each, on the Metric's page. */
export function UndoNotes({ offers }: { offers: UndoOffer[] }) {
  if (!offers.length) return null;
  return (
    <ul className="mb-4 flex flex-col gap-2">
      {offers.map((offer) => (
        <li key={offer.recording} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--color-rule-2)] bg-[var(--color-paper-2)] px-3 py-2 text-sm">
          <span className="min-w-0 break-words">You sent {offer.value === null ? "an addition" : <span className="fig">{offer.value}</span>} for {offer.periodLabel}. You can undo it for 24 hours after sending.</span>
          <UndoValue offer={offer} />
        </li>
      ))}
    </ul>
  );
}
