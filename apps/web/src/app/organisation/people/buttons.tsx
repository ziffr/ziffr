"use client";
// The two buttons of a person's row (GLOSSARY: Organisation Admin; spec 0114). The core decides; this only asks and says what came back.
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { shown, unwrap } from "@/lib/action-error";
import { blockOrganisationPerson, fileRemovalRequest, makeOrganisationAdmin, unblockDeletedOrganisationAccount, unblockOrganisationPerson, stepDownAsOrganisationAdmin } from "./actions";

// A button that carries a person's name wraps a long one: on a phone a single line runs off both sides.
const NAMED = "h-auto min-h-11 w-full min-w-0 whitespace-normal break-words py-2 md:h-auto md:min-h-9 md:w-auto";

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
        <Button type="button" variant="destructive" className={NAMED} disabled={pending} onClick={() => start(async () => {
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
export function UnblockButton({ personId, blockId, name }: { name: string } & ({ personId: string; blockId?: never } | { blockId: string; personId?: never })) {
  const [pending, start] = useTransition();
  return (
    <Button type="button" variant="outline" className="h-11 w-full md:h-9 md:w-auto" disabled={pending} aria-label={`Unblock ${name}`} onClick={() => start(async () => {
      try {
        unwrap(await (blockId ? unblockDeletedOrganisationAccount(blockId) : unblockOrganisationPerson(personId!)));
        toast.success(`${name} is unblocked`);
      } catch (err) {
        toast.error("That did not work", { description: shown(err) });
      }
    })}>Unblock</Button>
  );
}

/** Asks the Owners to remove the person from their Workspaces, or removes them at once after a plain confirm. */
export function RemoveButton({ personId, name, workspaces }: { personId: string; name: string; workspaces: { id: string; name: string }[] }) {
  const [asking, setAsking] = useState(false);
  const [chosen, setChosen] = useState<string[]>(workspaces.map((w) => w.id));
  const [now, setNow] = useState(false);
  const [pending, start] = useTransition();
  if (!asking) return <Button type="button" variant="outline" className="h-11 w-full md:h-9 md:w-auto" aria-label={`Remove ${name}`} onClick={() => setAsking(true)}>Remove</Button>;
  return (
    <div className="flex flex-col gap-2 rounded-md border p-3">
      <p className="text-sm">Remove {name} from these Workspaces:</p>
      {workspaces.map((w) => (
        <label key={w.id} className="flex min-h-11 items-center gap-2 text-sm md:min-h-0">
          <Checkbox checked={chosen.includes(w.id)} onCheckedChange={(v) => setChosen(v === true ? [...chosen, w.id] : chosen.filter((x) => x !== w.id))} />
          <span className="break-words">{w.name}</span>
        </label>
      ))}
      <label className="flex min-h-11 items-start gap-2 text-sm md:min-h-0">
        <Checkbox checked={now} onCheckedChange={(v) => setNow(v === true)} />
        <span>Remove now, without asking the Owners</span>
      </label>
      <p className="text-sm text-muted-foreground">{now ? `${name} is removed at once. What ${name} looked after goes to the Owner who has been there longest, who can pass it on. All the Owners are told.` : "The Owners of each Workspace are asked. They choose who takes over, and nothing changes until they do."}</p>
      <div className="flex flex-col gap-2 md:flex-row">
        <Button type="button" variant={now ? "destructive" : "default"} className={NAMED} disabled={pending || chosen.length === 0} onClick={() => start(async () => {
          try {
            const done = unwrap(await fileRemovalRequest(personId, chosen, now));
            toast.success(done.state === "removed" ? `${name} is removed` : "Asked. The Owners decide.");
            setAsking(false);
          } catch (err) {
            toast.error("That did not work", { description: shown(err) });
          }
        })}>{now ? `Remove ${name} now` : "Ask the Owners"}</Button>
        <Button type="button" variant="outline" className="h-11 w-full md:h-9 md:w-auto" disabled={pending} onClick={() => setAsking(false)}>Cancel</Button>
      </div>
    </div>
  );
}
