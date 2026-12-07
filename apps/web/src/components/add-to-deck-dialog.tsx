"use client";
// "Add to deck…" from a widget's menu (ticket #1) and "Add to a deck…" on a shown Snapshot (spec 0061; GLOSSARY:
// Widget, Snapshot, Deck): pick a deck the person may change, or a new one; for a widget on a drawn deck also a slide or
// a new one. A drawn deck opens with an independent copy of the widget there, or with the Snapshot's slides at its end;
// a deck Ziffr makes gets new slides at its end, of the widget's Metrics or of the Snapshot's parts. The decks
// are asked for when the panel opens (spec 0050), so a dashboard full of widgets loads none of them.
import { useEffect, useId, useState, useTransition } from "react";
import { toast } from "sonner";
import { shown, unwrap } from "@/lib/action-error";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { addSnapshotToDeck, addToDeck, deckChoices } from "@/app/convert-actions";
import type { DeckTarget } from "@ziffr/core/deck-additions";
import { useSlideEditorShows } from "@/decks/use-slide-editor";
import { SlideOverWindow } from "./slide-over-window";

const NEW = "new";

/** What is added: a copy of one widget, or a Snapshot's slides. */
type Source = { widgetId: number } | { snapshotId: number };

/** The window behind "Add to deck…", in the side panel while `open`. */
export function AddToDeckDialog({ open, onOpenChange, ...source }: Source & { open: boolean; onOpenChange: (open: boolean) => void }) {
  if (!open) return null;
  const widget = "widgetId" in source;
  return (
    <SlideOverWindow short title={widget ? "Add to deck" : "Add to a deck"} description={widget ? "This widget goes on a slide of the deck you pick, which then opens. The widget here stays as it is." : "A slide for each part of this Snapshot goes at the end of the deck you pick. The numbers never change, and each person sees them only if they may open the Snapshot."} onClose={() => onOpenChange(false)}>
      <AddToDeckForm source={source} onClose={() => onOpenChange(false)} />
    </SlideOverWindow>
  );
}

function AddToDeckForm({ source, onClose }: { source: Source; onClose: () => void }) {
  const [choices, setChoices] = useState<{ decks: DeckTarget[]; newDeckIsMade: boolean } | null>(null);
  const [deck, setDeck] = useState<string>(NEW);
  const [slide, setSlide] = useState<string>(NEW);
  const [pending, start] = useTransition();
  const widget = "widgetId" in source;
  // A drawn new deck is offered only where the slide editor can show; one Ziffr makes needs no editor.
  const editor = useSlideEditorShows();
  const id = useId();
  // The demo keeps its drawn decks for Snapshots.
  const decks = choices && (widget || choices.newDeckIsMade ? choices.decks : choices.decks.filter((d) => !d.made));
  const newDeck = choices?.newDeckIsMade || editor;
  const nowhere = newDeck === false && decks?.length === 0;

  useEffect(() => {
    if (choices) return;
    start(async () => {
      try {
        const answer = unwrap(await deckChoices());
        setChoices(answer);
        const first = answer.decks.find((d) => widget || answer.newDeckIsMade || !d.made);
        if (first) setDeck(String(first.id));
      } catch (e) {
        toast.error("Your decks could not be listed", { description: shown(e) });
      }
    });
  }, [choices, widget]);

  const chosen = decks?.find((d) => String(d.id) === deck) ?? null;
  const add = () => start(async () => {
    try {
      // On success the server opens the deck; only a refusal comes back.
      const into = chosen ? chosen.id : null;
      unwrap(await ("widgetId" in source ? addToDeck(source.widgetId, into, chosen && !chosen.made && slide !== NEW ? slide : null) : addSnapshotToDeck(source.snapshotId, into)));
    } catch (e) {
      if ((e as { digest?: string }).digest?.startsWith("NEXT_REDIRECT")) throw e;
      toast.error("Not added", { description: shown(e) });
    }
  });

  return (
    <div className="space-y-3">
        {!decks ? <p className="text-sm text-muted-foreground">Listing your decks…</p> : (
          <FieldGroup className="gap-3 text-sm">
            {!nowhere && <Field>
              <FieldLabel htmlFor={`${id}-deck`}>Deck</FieldLabel>
              <NativeSelect id={`${id}-deck`} className="w-full" value={deck} onChange={(e) => { setDeck(e.target.value); setSlide(NEW); }} aria-label="Deck">
                {decks.map((d) => <NativeSelectOption key={d.id} value={d.id}>{d.name}</NativeSelectOption>)}
                {newDeck && <NativeSelectOption value={NEW}>New deck</NativeSelectOption>}
              </NativeSelect>
            </Field>}
            {nowhere && <p className="text-xs text-muted-foreground">Only decks drawn in the slide editor take {widget ? "a widget" : "a Snapshot"}, and it has no license key on this Installation. Make a deck from a dashboard or a Deck Template instead.</p>}
            {newDeck && !decks.length && <p className="text-xs text-muted-foreground">You may change no deck yet: a new one is made, named after the {widget ? "widget" : "Snapshot"}.</p>}
            {chosen?.made && <p className="text-xs text-muted-foreground">{widget ? "It becomes a new slide at the end of the deck." : "Each part that draws a Metric becomes a slide at the end of the deck. Words written on the Snapshot stay with it."}</p>}
            {chosen && !chosen.made && widget && (
              <Field>
                <FieldLabel htmlFor={`${id}-slide`}>Slide</FieldLabel>
                <NativeSelect id={`${id}-slide`} className="w-full" value={slide} onChange={(e) => setSlide(e.target.value)} aria-label="Slide">
                  <NativeSelectOption value={NEW}>New slide at the end</NativeSelectOption>
                  {chosen.slides.map((s) => <NativeSelectOption key={s.id} value={s.id}>{s.name}</NativeSelectOption>)}
                </NativeSelect>
              </Field>
            )}
          </FieldGroup>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button disabled={!decks || pending || (!chosen && !newDeck)} onClick={add}>Add to {chosen ? "deck" : "a new deck"}</Button>
        </div>
    </div>
  );
}
