"use client";
// The two buttons of a person's row (GLOSSARY: Organisation Admin; spec 0114). The core decides; this only asks and says what came back.
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { shown, unwrap } from "@/lib/action-error";
import { blockOrganisationPerson, makeOrganisationAdmin, unblockOrganisationPerson, stepDownAsOrganisationAdmin } from "./actions";

/** Makes the person an Organisation Admin. */
export function MakeAdminButton({ personId, name }: { personId: string; name: string }) {
  const [pending, start] = useTransition();
  return (
    <Button type="button" variant="outline" className="h-11 w-full md:h-9 md:w-auto" disabled={pending} aria-label={`Make ${name} an Organisation Admin`} onClick={() => start(async () => {
      try {
        unwrap(await makeOrganisationAdmin(personId));
        toast.success(`${name} is now an Organisation Admin`);
      } catch (err) {
        toast.error("That did not work", { description: shown(err) });
      }
    })}>Make Organisation Admin</Button>
  );
}

/** The signed-in Organisation Admin steps down. */
export function StepDownButton() {
  const [pending, start] = useTransition();
  return (
    <Button type="button" variant="outline" className="h-11 w-full md:h-9 md:w-auto" disabled={pending} onClick={() => start(async () => {
      try {
        unwrap(await stepDownAsOrganisationAdmin());
        toast.success("You stepped down as Organisation Admin");
      } catch (err) {
        toast.error("That did not work", { description: shown(err) });
      }
    })}>Step down</Button>
  );
}

/** Blocks the person for the whole Organisation after a plain confirm, with a note the Owners read (optional). */
export function BlockButton({ personId, name }: { personId: string; name: string }) {
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState("");
  const [pending, start] = useTransition();
  if (!asking) return <Button type="button" variant="outline" className="h-11 w-full md:h-9 md:w-auto" aria-label={`Block ${name}`} onClick={() => setAsking(true)}>Block</Button>;
  return (
    <div className="flex flex-col gap-2 rounded-md border p-3">
      <p className="text-sm">Block {name} in all of this Organisation&apos;s Workspaces? They cannot get in until you unblock them. What they made stays where it is.</p>
      <label className="text-sm" htmlFor={`block-note-${personId}`}>Why (optional, the Owners read it)</label>
      <Textarea id={`block-note-${personId}`} className="text-base" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
      <div className="flex flex-col gap-2 md:flex-row">
        <Button type="button" variant="destructive" className="h-11 w-full md:h-9 md:w-auto" disabled={pending} onClick={() => start(async () => {
          try {
            unwrap(await blockOrganisationPerson(personId, note));
            toast.success(`${name} is blocked`);
            setAsking(false);
          } catch (err) {
            toast.error("That did not work", { description: shown(err) });
          }
        })}>Block {name}</Button>
        <Button type="button" variant="outline" className="h-11 w-full md:h-9 md:w-auto" disabled={pending} onClick={() => setAsking(false)}>Cancel</Button>
      </div>
    </div>
  );
}

/** Lifts the block. */
export function UnblockButton({ personId, name }: { personId: string; name: string }) {
  const [pending, start] = useTransition();
  return (
    <Button type="button" variant="outline" className="h-11 w-full md:h-9 md:w-auto" disabled={pending} aria-label={`Unblock ${name}`} onClick={() => start(async () => {
      try {
        unwrap(await unblockOrganisationPerson(personId));
        toast.success(`${name} is unblocked`);
      } catch (err) {
        toast.error("That did not work", { description: shown(err) });
      }
    })}>Unblock</Button>
  );
}
