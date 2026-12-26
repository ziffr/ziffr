"use client";
// "Make a deck" on a dashboard or a Snapshot (spec 0061; GLOSSARY: Deck, Snapshot, Snapshot Part): the person says
// which numbers the new deck shows, the live ones or a shown Snapshot's, which never change. From a dashboard the
// live ones come first; from a shown Snapshot, its own. The core decides what each choice may hold.
import { Checkbox } from "@/components/ui/checkbox";
import { useId, useState, useTransition } from "react";
import { toast } from "sonner";
import { shown, unwrap } from "@/lib/action-error";
import { Button } from "@/components/ui/button";
import { Field, FieldContent, FieldDescription, FieldLabel, FieldLegend, FieldSet, FieldTitle } from "@/components/ui/field";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { makeDeck, makeDeckFromSnapshot } from "@/app/convert-actions";
import type { SectionChoice } from "@ziffr/core/deck-sections";
import { DECK_DESCRIPTION_LIMITS } from "@ziffr/pack/deck-description";
import { SlideOverWindow } from "./slide-over-window";

/** Where the deck is made from: a dashboard with its shown Snapshots, or one Snapshot, which may still be a draft. */
export type DeckSource = { dashboardId: number } & ({ snapshots: { id: number; label: string }[] } | { snapshot: { id: number; label: string; shown: boolean } });

/** What a deck that would be too long is answered with, for one choice of numbers. */
type TooLong = { slides: number; sections: SectionChoice[]; out: number[] };

/** The Sections of a deck that would have too many slides: ticked ones go in. Nothing was made yet and nothing is cut without being said. */
function SectionsToLeaveOut({ long, onChange }: { long: TooLong; onChange: (out: number[]) => void }) {
  const left = slidesLeft(long);
  const max = DECK_DESCRIPTION_LIMITS.slides;
  return (
    <FieldSet>
      <FieldLegend variant="label">Which Sections go into the deck</FieldLegend>
      <p role="status" className="text-muted-foreground">
        {left > max ? `The deck would have ${left} slides, and a deck takes ${max} at most. Untick Sections to leave them out.` : `The deck will have about ${left} slides.`}
      </p>
      <ul>
        {long.sections.map((s) => (
          <li key={s.id}>
            <label className="flex min-h-11 items-center gap-3">
              <Checkbox checked={!long.out.includes(s.id)} onCheckedChange={(on) => onChange(on === true ? long.out.filter((id) => id !== s.id) : [...long.out, s.id])} />
              <span className="min-w-0 flex-1 break-words">{s.name}</span>
              <span className="shrink-0 text-muted-foreground tabular-nums">{s.slides === 1 ? "1 slide" : `${s.slides} slides`}</span>
            </label>
          </li>
        ))}
      </ul>
    </FieldSet>
  );
}

/** How many slides are left without the unticked Sections. */
const slidesLeft = ({ slides, sections, out }: TooLong) => slides - sections.filter((s) => out.includes(s.id)).reduce((n, s) => n + s.slides, 0);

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
  const [kept, setKept] = useState(Boolean(one?.shown));
  const [snapshot, setSnapshot] = useState(choices[0]?.id);
  const [pending, start] = useTransition();
  const [long, setLong] = useState<TooLong | null>(null);
  const none = one ? "Show this Snapshot to everyone with access to use its numbers." : "Take a Snapshot of the dashboard and show it to use its numbers.";
  const make = () => start(async () => {
    try {
      // On success the server opens the deck; only a refusal, or a deck that would be too long, comes back.
      const out = long?.out ?? [];
      const answer = unwrap(await (kept && snapshot ? makeDeckFromSnapshot(snapshot, out) : makeDeck(source.dashboardId, out)));
      // The count is of a deck without those already left out: they stay in the list, so the slides they take are added again.
      if (answer?.tooLong) {
        const gone = (long?.sections ?? []).filter((s) => out.includes(s.id) && !answer.tooLong.sections.some((x) => x.id === s.id));
        setLong({ slides: answer.tooLong.slides + gone.reduce((n, s) => n + s.slides, 0), sections: [...answer.tooLong.sections, ...gone], out: gone.map((s) => s.id) });
      }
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
          <FieldDescription>Slides with the dashboard&rsquo;s Metrics and Sections. The numbers change as values are recorded or corrected.</FieldDescription>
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
          <FieldDescription>A slide for each part or Section of the Snapshot. The numbers never change. Each person sees them only if they may open the Snapshot: sharing the deck does not show them.</FieldDescription>
          {!choices.length && <FieldDescription className="font-medium text-foreground">{none}</FieldDescription>}
          {!one && choices.length > 0 && (
            // The arrow keys choose in this list: the radio group around it would take them to move between its choices.
            <NativeSelect aria-label="Which Snapshot" value={snapshot} onChange={(e) => { setSnapshot(Number(e.target.value)); setKept(true); setLong(null); }} onKeyDown={(e) => { if (/^(Arrow|Home|End)/.test(e.key)) e.stopPropagation(); }} className="mt-2 w-full max-md:[&_select]:h-11">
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
        <RadioGroup name="deck-numbers" aria-labelledby={numbersId} value={kept ? "snapshot" : "live"} onValueChange={(v) => { setKept(v === "snapshot"); setLong(null); }}>
          {/* The default stands first. */}
          {one?.shown ? <>{snapshotChoice}{live}</> : <>{live}{snapshotChoice}</>}
        </RadioGroup>
      </FieldSet>
      {long && <SectionsToLeaveOut long={long} onChange={(out) => setLong({ ...long, out })} />}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
        <Button type="submit" disabled={pending || (long !== null && slidesLeft(long) > DECK_DESCRIPTION_LIMITS.slides)}>Make deck</Button>
      </div>
    </form>
  );
}
