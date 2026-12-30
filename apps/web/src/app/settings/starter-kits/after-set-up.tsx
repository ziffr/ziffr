"use client";
// An installed Pack's ways in its row (spec 0068; GLOSSARY: Pack): set it up where nobody has, else finish it, open its
// dashboard, choose who provides the numbers, set the asked numbers for a new period, change who approves, invite the
// people of the set-up or check a number sent. What follows a set-up is shown only where the core offers it to this
// Owner or Admin; each way leads to a screen of its own, which checks again.
import { afterHref, type AfterTask } from "@/app/use-pack/paths";
import type { PackCard } from "@ziffr/core/pack-after-card";

/** One way after a set-up: where it leads, and what it is called. */
export type Way = [href: string, words: string];

/** The ways of one installed Pack, the first being the one its row shows. `sets` says whether the Pack added anything
 * to set up (a Dashboard, Deck or Workflow Template); `card` is what the core knows of its set-up, or null where there
 * is no record of one. */
export function waysOf(installId: number, sets: boolean, card: PackCard | null): Way[] {
  const flow = `/use-pack/${installId}`;
  const first: Way[] = sets && !card?.setUp ? [[flow, "Set it up"]] : [];
  if (!card) return first;
  const after = (task: AfterTask, words: string): Way => [afterHref(installId, task), words];
  const finish: Way[] = card.finish === "you" ? [[flow, "Finish setting up"]] : [];
  const dashboard: Way[] = card.dashboard === null ? [] : [[`/dashboards/${card.dashboard}`, "Open dashboard"]];
  // With nobody left to invite, a number that waits for this person's own check still has its way there.
  const people: Way[] = card.invite ? [after("invite", "Invite the people from this set-up")] : card.check ? [after("invite", "Check your number")] : [];
  return [
    ...first,
    ...finish,
    ...dashboard,
    ...(card.providers ? [after("providers", "Choose who provides them")] : []),
    ...(card.typeable ? [after("providers", "Have someone type them for now")] : []),
    ...(card.numbers ? [after("targets", card.numbers)] : []),
    ...(card.approver ? [after("approver", "Change who approves")] : []),
    ...people,
  ];
}

/** What a row says of a set-up that waits for someone. */
export function SetUpNotes({ card }: { card: PackCard | null }) {
  const providers = card?.providers ?? 0;
  return (
    <>
      {card?.finish === "someone" && <p className="text-muted-foreground">Someone else started setting this Starter Kit up here. They can finish it.</p>}
      {providers > 0 && <p className="text-muted-foreground">Nobody provides {providers === 1 ? "one of its numbers" : `${providers} of its numbers`} yet.</p>}
    </>
  );
}
