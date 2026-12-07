"use client";
// "Make a deck" on a dashboard or a Snapshot (spec 0061; GLOSSARY: Deck, Snapshot, Snapshot Part): the person says
// which numbers the new deck shows, the live ones or a shown Snapshot's, which never change. From a dashboard the
// live ones come first; from a shown Snapshot, its own. The core decides what each choice may hold.
import { useEffect, useId, useState, useTransition } from "react";
import { toast } from "sonner";
import { shown, unwrap } from "@/lib/action-error";
import { Button } from "@/components/ui/button";
import { Field, FieldContent, FieldDescription, FieldLabel, FieldLegend, FieldSet, FieldTitle } from "@/components/ui/field";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { deckChoices, makeDeck, makeDeckFromSnapshot } from "@/app/convert-actions";
import { useSlideEditorShows } from "@/decks/use-slide-editor";
import { SlideOverWindow } from "./slide-over-window";

/** Where the deck is made from: a dashboard with its shown Snapshots, or one Snapshot, which may still be a draft. */
export type DeckSource = { dashboardId: number } & ({ snapshots: { id: number; label: string }[] } | { snapshot: { id: number; label: string; shown: boolean } });

/** The window behind "Make a deck…", in the side panel while mounted. */
export function MakeDeckDialog({ source, onClose }: { source: DeckSource; onClose: () => void }) {
  return (
    <SlideOverWindow short title="Make a deck" description="Choose which numbers the new deck shows." onClose={onClose}>
      <MakeDeckForm source={source} onClose={onClose} />
    </SlideOverWindow>
  );
}

/** The form: the two kinds of numbers, and which Snapshot where there is more than one to pick. */
function MakeDeckForm({ source, onClose }: { source: DeckSource; onClose: () => void }) {
  const one = "snapshot" in source ? source.snapshot : null;
  const choices = "snapshots" in source ? source.snapshots : one!.shown ? [one!] : [];
  // A deck Ziffr makes shows a Snapshot anywhere. The demo draws it in the slide editor, so there it is offered only
  // where that can show.
  const shows = useSlideEditorShows();
  const [made, setMade] = useState<boolean | null>(null);
  useEffect(() => {
    // Where the question fails, the editor decides, as for a drawn deck.
    deckChoices().then((answer) => setMade(unwrap(answer).newDeckIsMade)).catch(() => setMade(false));
  }, []);
  const editor = made === null ? null : made || shows;
  const [wanted, setKept] = useState(Boolean(one?.shown));
  const kept = wanted && editor !== false;
  const [snapshot, setSnapshot] = useState(choices[0]?.id);
  const [pending, start] = useTransition();
  const none = one ? "Show this Snapshot to everyone with access to use its numbers." : "Take a Snapshot of the dashboard and show it to use its numbers.";
  const make = () => start(async () => {
    try {
      // On success the server opens the deck; only a refusal comes back.
      unwrap(await (kept && snapshot ? makeDeckFromSnapshot(snapshot) : makeDeck(source.dashboardId)));
    } catch (err) {
      if ((err as { digest?: string }).digest?.startsWith("NEXT_REDIRECT")) throw err;
      toast.error("No deck made", { description: shown(err) });
    }
  });
  const numbersId = useId();
  const live = (
    <FieldLabel>
      <Field orientation="horizontal">
        <RadioGroupItem value="live" />
        <FieldContent>
          <FieldTitle>Live numbers</FieldTitle>
          <FieldDescription>Slides with the dashboard&rsquo;s Metrics. The numbers change as values are recorded or corrected.</FieldDescription>
        </FieldContent>
      </Field>
    </FieldLabel>
  );
  const snapshotChoice = (
    <FieldLabel>
      <Field orientation="horizontal">
        <RadioGroupItem value="snapshot" disabled={!choices.length} />
        <FieldContent className="min-w-0">
          <FieldTitle>{one ? `The numbers of ${one.label}` : "A Snapshot's numbers"}</FieldTitle>
          <FieldDescription>A slide for each part of the Snapshot. The numbers never change. Each person sees them only if they may open the Snapshot: sharing the deck does not show them.</FieldDescription>
          {!choices.length && <FieldDescription className="font-medium text-foreground">{none}</FieldDescription>}
          {!one && choices.length > 0 && (
            // The arrow keys choose in this list: the radio group around it would take them to move between its choices.
            <NativeSelect aria-label="Which Snapshot" value={snapshot} onChange={(e) => { setSnapshot(Number(e.target.value)); setKept(true); }} onKeyDown={(e) => { if (/^(Arrow|Home|End)/.test(e.key)) e.stopPropagation(); }} className="mt-2 w-full max-md:[&_select]:h-11">
              {choices.map((s) => <NativeSelectOption key={s.id} value={s.id}>{s.label}</NativeSelectOption>)}
            </NativeSelect>
          )}
        </FieldContent>
      </Field>
    </FieldLabel>
  );
  return (
    <form className="space-y-3 text-sm" onSubmit={(e) => { e.preventDefault(); make(); }}>
      <FieldSet>
        <FieldLegend id={numbersId} className="sr-only">Numbers</FieldLegend>
        <RadioGroup name="deck-numbers" aria-labelledby={numbersId} value={kept ? "snapshot" : "live"} onValueChange={(v) => setKept(v === "snapshot")}>
          {/* The default stands first. */}
          {editor === false ? <>{live}<p className="text-xs text-muted-foreground">Slides with a Snapshot&rsquo;s numbers need the slide editor, which has no license key on this Installation.</p></> : one?.shown ? <>{snapshotChoice}{live}</> : <>{live}{snapshotChoice}</>}
        </RadioGroup>
      </FieldSet>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
        <Button type="submit" disabled={pending || editor === null}>Make deck</Button>
      </div>
    </form>
  );
}
