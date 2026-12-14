"use client";
// Starting a deck from a Deck Template (spec 0030, spec 0069; GLOSSARY: Deck Template, Slot): a name, a template and
// a Metric for each of its Slots, picked once however many slides show it. Where Ziffr leaves a slide out, the dialog
// says which and why before the deck opens. The core checks every Metric again; this only offers what the page sent.
import { fillsComplete } from "@ziffr/core/team-templates";
import type { DeckMakingNote } from "@ziffr/core/deck-template-slides";
import type { DeckTemplateSummary } from "@ziffr/core/deck-templates";
import { createDeckFromTemplate } from "@/app/deck-workflow-template-actions";
import { FromAPack } from "@/components/from-a-pack";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field, FieldContent, FieldDescription, FieldLabel, FieldLegend, FieldSet, FieldTitle } from "@/components/ui/field";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { TYPE_WORDS } from "@/decks/slides/type-words";
import { shown, unwrap } from "@/lib/action-error";
import { LayoutTemplate } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { toast } from "sonner";
import { DECK_OFFERED_REFUSED, MAX_OFFERED_PER_DECK, OFFERED_PICK_WORDS } from "@ziffr/core/offered-limits";
import { useOfferedPick } from "./offered-pick";
import { SlotFills } from "./slot-fills";

/** A button that opens the dialog for a new deck from one of the team's Deck Templates. */
export function NewDeckFromTemplate({ templates, metrics, people }: { templates: DeckTemplateSummary[]; metrics: { id: number; name: string }[]; people: Record<string, { name: string }> }) {
  const router = useRouter();
  const nameId = useId();
  const templateId = useId();
  const [open, setOpen] = useState(false);
  // The Offered Metrics this person may place (null for a Guest and while it loads), asked once the dialog opens. A Slot whose slides
  // cannot draw one lists none and says why (spec 0100 decision 4); the core refuses it again when the deck is made. A Deck holds 20.
  const offeredList = useOfferedPick(undefined, open);
  const [pending, start] = useTransition();
  const [picked, setPicked] = useState<number | null>(null);
  const [name, setName] = useState("");
  const [fills, setFills] = useState<number[][]>([]);
  const [made, setMade] = useState<{ href: string; notes: DeckMakingNote[] } | null>(null);
  const t = templates.find((x) => x.id === picked) ?? null;
  const pick = (x: DeckTemplateSummary) => {
    setPicked(x.id);
    // Each Slot starts with the first Metric it was made with that this viewer sees; a Slot with none, such as a Pack's,
    // with the one Metric of its name, as setting up from a Pack names them.
    setFills(x.slots.map((s) => {
      const made = (s.exampleIds ?? []).filter((m) => metrics.some((y) => y.id === m)).slice(0, s.multiple ? 50 : 1);
      const named = metrics.filter((y) => y.name === s.label);
      return made.length || named.length !== 1 ? made : [named[0].id];
    }));
  };
  const ready = !!t && fillsComplete(t.slots, fills);
  const make = () => start(async () => {
    try {
      const answer = unwrap(await createDeckFromTemplate(t!.id, name, fills));
      if (answer.notes.length) return setMade(answer);
      setOpen(false);
      router.push(answer.href);
    } catch (e) {
      toast.error("Not done", { description: shown(e) });
    }
  });
  return (
    <>
      <Button type="button" variant="outline" className="max-md:min-h-11" onClick={() => { setMade(null); setOpen(true); }}><LayoutTemplate aria-hidden /> From a Deck Template</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="flex max-h-[min(48rem,calc(100vh-2rem))] flex-col sm:max-w-2xl">
          <DialogTitle className="flex items-center gap-2"><LayoutTemplate aria-hidden className="size-4" /> New deck from a Deck Template</DialogTitle>
          <DialogDescription>{made ? "The deck is made. This is what Ziffr left out." : "Pick a template, then a Metric for each of its places, once even when several slides show it. The deck is yours; the template stays as it is."}</DialogDescription>
          {made ? (
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto">
              <ul aria-label="Slides left out or cut short" className="space-y-2 text-sm">
                {made.notes.map((n, i) => (
                  <li key={i} className="break-words rounded-[var(--radius-control)] border border-dashed border-[var(--border)] p-3">
                    <span className="font-medium">{TYPE_WORDS[n.type] ?? n.type}, slide {n.slide} of the template: {n.made ? "shows less" : "not made"}.</span> {n.why}
                  </li>
                ))}
              </ul>
              <div className="flex justify-end">
                <Button type="button" className="max-md:min-h-11" onClick={() => { setOpen(false); router.push(made.href); }}>Open the deck</Button>
              </div>
            </div>
          ) : (
          <form className="-mx-1 min-h-0 flex-1 space-y-4 overflow-y-auto px-1 pb-1" onSubmit={(e) => { e.preventDefault(); if (ready) make(); }}>
            <Field>
              <FieldLabel htmlFor={nameId}>Name</FieldLabel>
              <Input id={nameId} value={name} onChange={(e) => setName(e.target.value)} maxLength={120} placeholder={t?.name ?? "Name of the new deck"} className="max-md:h-11 max-md:text-base" />
            </Field>
            <FieldSet className="gap-0">
              <FieldLegend id={templateId} variant="label" className="mb-1">Template</FieldLegend>
              <RadioGroup name="deck-template" aria-labelledby={templateId} value={picked} onValueChange={(v) => { const x = templates.find((o) => o.id === v); if (x) pick(x); }}>
                <ul className="grid gap-2 sm:grid-cols-2">
                  {templates.map((x) => (
                    <li key={x.id}>
                      <FieldLabel className="h-full">
                        <Field orientation="horizontal">
                          <RadioGroupItem value={x.id} />
                          <FieldContent>
                            <FieldTitle>{x.name}</FieldTitle>
                            <FieldDescription>{x.description ? `${x.description} ` : ""}<span className="fig">{x.slides}</span> slide{x.slides === 1 ? "" : "s"}, by {people[x.owner_id]?.name.split(" ")[0] ?? "a former member"}.{x.made ? "" : " Drawn in the old editor: Ziffr makes its own slides from the Metrics you pick."}</FieldDescription>
                          </FieldContent>
                        </Field>
                      </FieldLabel>
                    </li>
                  ))}
                </ul>
              </RadioGroup>
              <FromAPack className="mt-2" />
            </FieldSet>
            {t && (
              <div className="space-y-3">
                {t.slots.length > 0 && <h3 className="text-sm font-medium">Metrics for its places</h3>}
                <SlotFills slots={t.slots} metrics={metrics} fills={fills} onChange={setFills} offered={offeredList ? { pick: { ...offeredList, used: 0, limit: MAX_OFFERED_PER_DECK }, view: null, full: OFFERED_PICK_WORDS.deckFull, refusals: t.offeredRefused.map((r) => (r ? DECK_OFFERED_REFUSED : null)) } : undefined} />
                {!metrics.length && t.slots.length > 0 && <p className="text-sm text-muted-foreground">You see no Metrics yet to fill it with.</p>}
              </div>
            )}
            <div className="flex justify-end gap-2 pt-1">
              <Button type="button" variant="outline" className="max-md:min-h-11" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" className="max-md:min-h-11" disabled={!ready || pending}>Create deck</Button>
            </div>
          </form>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
