"use client";
// GLOSSARY: Content. One line of "Private items of Ben: 3" with the actions that move everything Ben owns, private items
// included, to someone else, archive it or bring it back (spec 0084 ticket C4, decision 13). It shows the count and the person's name only; what the items
// are is never read here or sent here. The result is a count too.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/confirm-dialog";
import { archiveEverything, handOverEverything } from "./actions";
import { HandOverDialog, type Taker } from "./hand-over";

/** The count line for one owner, with its hand-over, archive and bring back. `hidden`: the count is of items the viewer may not see. */
export function PrivateRow({ ownerId, name, count, takers, hidden = true, self = false }: { ownerId: string; name: string; count: number; takers: Taker[]; hidden?: boolean; self?: boolean }) {
  const [open, setOpen] = useState(false);
  const [said, setSaid] = useState("");
  const router = useRouter();
  const { confirm, dialog } = useConfirm();

  async function archive(archived: boolean) {
    const ok = await confirm({
      title: archived ? `Archive everything of ${name}?` : `Bring back everything of ${name}?`,
      description: archived
        ? `Every Dashboard and Deck ${name} owns here leaves the lists, including any you may not see. Their Dashboards take and send no Snapshots until brought back. Nothing is deleted, ${self ? "" : `${name} is told how many, `}and you can bring them back.`
        : `Every archived Dashboard and Deck ${name} owns here returns to the lists.`,
      confirmLabel: archived ? "Archive everything" : "Bring back everything",
    });
    if (!ok) return;
    const r = await archiveEverything(ownerId, archived);
    if ("error" in r) { setSaid(r.error); return; }
    setSaid(`${r.done} ${archived ? "archived" : "brought back"}${r.failed ? `, ${r.failed} could not be` : ""}.`);
    router.refresh();
  }
  return (
    <li className="flex flex-wrap items-center gap-x-3">
      <span className="[overflow-wrap:anywhere]">{hidden ? `Private items of ${name}: ${count}` : `${name}: ${count} ${count === 1 ? "Dashboard or Deck" : "Dashboards and Decks"}`}</span>
      <Button type="button" variant="ghost" className="min-h-11 px-2 sm:min-h-9" onClick={() => setOpen(true)} aria-label={`Hand over everything of ${name}`}>Hand over everything…</Button>
      <Button type="button" variant="ghost" className="min-h-11 px-2 sm:min-h-9" onClick={() => archive(true)} aria-label={`Archive everything of ${name}`}>Archive everything…</Button>
      <Button type="button" variant="ghost" className="min-h-11 px-2 sm:min-h-9" onClick={() => archive(false)} aria-label={`Bring back everything of ${name}`}>Bring back…</Button>
      {said && <span role="status" className="text-foreground">{said}</span>}
      {open && (
        <HandOverDialog
          subject={`everything of ${name}`} takers={takers} exclude={ownerId}
          what={hidden ? `Everything ${name} owns here moves to the new owner, including the ${count} private ${count === 1 ? "item" : "items"} you may not see. You are told how many, never which.` : `Everything ${name} owns here moves to the new owner.`}
          onClose={() => setOpen(false)}
          run={async (toId, keep) => {
            const r = await handOverEverything(ownerId, toId, keep);
            if ("error" in r) return r.error;
            setSaid(`${r.done} handed over${r.failed ? `, ${r.failed} could not be` : ""}.`);
            router.refresh();
            return null;
          }}
        />
      )}
      {dialog}
    </li>
  );
}
