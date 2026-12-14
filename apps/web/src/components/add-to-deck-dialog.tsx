"use client";
// "Add to deck…" from a widget's menu (ticket #1) and "Add to a deck…" on a shown Snapshot (spec 0061; GLOSSARY:
// Widget, Snapshot, Deck): pick a deck Ziffr makes that the person may change, or a new one. It gets new slides at its
// end, of the widget's Metrics or of the Snapshot's parts, and opens. The decks are asked for when the panel opens
// (spec 0050), so a dashboard full of widgets loads none of them.
import { useEffect, useId, useState, useTransition } from "react";
import { toast } from "sonner";
import { shown, unwrap } from "@/lib/action-error";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { addSnapshotToDeck, deckChoices } from "@/app/convert-actions";
import { addToDeckAsking } from "@/lib/place-consenting";
import type { DeckTarget } from "@ziffr/core/deck-additions";
import { SlideOverWindow } from "./slide-over-window";

const NEW = "new";

/** What is added: one widget's slide, or a Snapshot's slides. */
type Source = { widgetId: number } | { snapshotId: number };

/** The window behind "Add to deck…", in the side panel while `open`. */
export function AddToDeckDialog({ open, onOpenChange, ...source }: Source & { open: boolean; onOpenChange: (open: boolean) => void }) {
  if (!open) return null;
  const widget = "widgetId" in source;
  return (
    <SlideOverWindow short title={widget ? "Add to deck" : "Add to a deck"} description={widget ? "This widget becomes a new slide at the end of the deck you pick, which then opens. The widget here stays as it is." : "A slide for each part of this Snapshot goes at the end of the deck you pick. The numbers never change, and each person sees them only if they may open the Snapshot."} onClose={() => onOpenChange(false)}>
      <AddToDeckForm source={source} onClose={() => onOpenChange(false)} />
    </SlideOverWindow>
  );
}

function AddToDeckForm({ source, onClose }: { source: Source; onClose: () => void }) {
  const [decks, setDecks] = useState<DeckTarget[] | null>(null);
  const [deck, setDeck] = useState<string>(NEW);
  const [pending, start] = useTransition();
  const widget = "widgetId" in source;
  const id = useId();

  useEffect(() => {
    if (decks) return;
    start(async () => {
      try {
        const found = unwrap(await deckChoices());
        setDecks(found);
        if (found[0]) setDeck(String(found[0].id));
      } catch (e) {
        toast.error("Your decks could not be listed", { description: shown(e) });
      }
    });
  }, [decks]);

  const chosen = decks?.find((d) => String(d.id) === deck) ?? null;
  const add = () => start(async () => {
    try {
      // On success the server opens the deck; only a refusal comes back.
      const into = chosen ? chosen.id : null;
      unwrap(await ("widgetId" in source ? addToDeckAsking(source.widgetId, into) : addSnapshotToDeck(source.snapshotId, into)));
    } catch (e) {
      if ((e as { digest?: string }).digest?.startsWith("NEXT_REDIRECT")) throw e;
      toast.error("Not added", { description: shown(e) });
    }
  });

  return (
    <div className="space-y-3">
        {!decks ? <p className="text-sm text-muted-foreground">Listing your decks…</p> : (
          <FieldGroup className="gap-3 text-sm">
            <Field>
              <FieldLabel htmlFor={`${id}-deck`}>Deck</FieldLabel>
              <NativeSelect id={`${id}-deck`} className="w-full" value={deck} onChange={(e) => setDeck(e.target.value)} aria-label="Deck">
                {decks.map((d) => <NativeSelectOption key={d.id} value={d.id}>{d.name}</NativeSelectOption>)}
                <NativeSelectOption value={NEW}>New deck</NativeSelectOption>
              </NativeSelect>
            </Field>
            {!decks.length && <p className="text-xs text-muted-foreground">You may change no deck yet: a new one is made, named after the {widget ? "widget" : "Snapshot"}.</p>}
            {chosen && <p className="text-xs text-muted-foreground">{widget ? "It becomes a new slide at the end of the deck." : "Each part that draws a Metric becomes a slide at the end of the deck. Words written on the Snapshot stay with it."}</p>}
          </FieldGroup>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button disabled={!decks || pending} onClick={add}>Add to {chosen ? "deck" : "a new deck"}</Button>
        </div>
    </div>
  );
}
