"use client";
// "Set-up questions", the third step of a Pack Draft (spec 0073, ticket 4; GLOSSARY: Pack Draft, Set up, Position,
// Repeat): the words and numbers Export as Pack asks too, in the same fields, and the installer's screens as a try.
// Roles and lists are written in the file, which this page lets a person take out and put back.
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Play } from "lucide-react";
import { toast } from "sonner";
import { shown, unwrap } from "@/lib/action-error";
import { Button } from "@/components/ui/button";
import { saveDraftSetUp } from "@/app/pack-draft-actions";
import { TEXT_BUTTON } from "@/app/use-pack/parts";
import type { PackDraftSetUp } from "@ziffr/core/pack-draft-steps";
import type { NumberStyle } from "@ziffr/core/number-style";
import { PackSetUpFields, type SetUpState } from "./describe-set-up";
import { DraftFile } from "./draft-upload";
import { stepPath } from "./draft-steps";
import { TryIt } from "./try-it";

const ADD_A_ROLE = "https://docs.ziffr.net/packs-and-themes/add-a-role/";

/** The step's form, the note about roles and the try. */
export function DraftQuestions({ draft, viewer, numberStyle }: { draft: PackDraftSetUp; viewer: string; numberStyle: NumberStyle }) {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [state, setState] = useState<SetUpState>({ setUp: draft.setUp, setUpProblems: [], numbers: draft.numbers, positions: draft.positions, repeats: draft.repeats, setUps: draft.setUps });
  const [trying, setTrying] = useState(false);
  const [pending, start] = useTransition();
  const save = (then?: string) => start(async () => {
    try {
      const res = unwrap(await saveDraftSetUp(draft.id, { seen: draft.updatedAt, setUp: state.setUp }));
      if (res.saved) {
        setState((s) => ({ ...s, setUpProblems: [] }));
        toast.success("Saved");
        if (then) router.push(then);
        return;
      }
      setState((s) => ({ ...s, setUpProblems: res.problems }));
      toast.error("Not saved", { description: "See what to change at the fields." });
      // The first field with a problem takes the focus, once it is marked.
      requestAnimationFrame(() => form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
    } catch (e) {
      toast.error("Not saved", { description: shown(e) });
    }
  });
  const whole = state.setUpProblems.filter((p) => p.field === "");
  return (
    <div className="max-w-2xl space-y-8 text-sm [overflow-wrap:anywhere]">
      {draft.positions.length === 0 && draft.repeats.length === 0 && (
        <div className="space-y-2 rounded-[var(--radius-input)] bg-muted p-3">
          <p>This Pack has no roles, such as who approves a number, and no lists, such as your shops. You add them in the file: download it, change it and upload it again. <a href={ADD_A_ROLE} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center underline md:min-h-0">Add a role<span className="sr-only"> (opens in a new tab)</span></a></p>
          <div className="space-y-2"><DraftFile id={draft.id} name={draft.tried.pack.name} fromGithub={draft.fromGithub} disabled={pending}>{null}</DraftFile></div>
        </div>
      )}
      <form ref={form} noValidate className="phone-fields space-y-5" onSubmit={(e) => { e.preventDefault(); save(stepPath(draft.id, 4)); }}>
        <PackSetUpFields state={state} setState={setState} />
        {whole.length > 0 && <ul role="alert" className="space-y-1 font-medium text-destructive">{whole.map((p, i) => <li key={i}>{p.message}</li>)}</ul>}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" className={TEXT_BUTTON} disabled={pending}>Save and go on <ArrowRight aria-hidden /></Button>
          <Button type="button" variant="outline" className={TEXT_BUTTON} disabled={pending} onClick={() => save()}>Save</Button>
        </div>
      </form>
      <section aria-labelledby="installer-screens" className="space-y-2">
        <h2 id="installer-screens" className="font-medium">The installer&rsquo;s screens</h2>
        <p className="text-muted-foreground">Walk through what whoever gets your Pack sees, with made-up people. It shows what is saved. Nothing is made or sent.</p>
        <Button type="button" variant="outline" className={TEXT_BUTTON} onClick={() => setTrying(true)}><Play aria-hidden /> Try it</Button>
      </section>
      {trying && <TryIt made={draft.tried} viewer={viewer} numberStyle={numberStyle} back="Back to the questions" onClose={() => setTrying(false)} />}
    </div>
  );
}
