"use client";
// GLOSSARY: Content. One line of "Private items of Ben: 3" with the action that moves everything Ben owns, private items
// included, to someone else (spec 0084 ticket C4, decision 13). It shows the count and the person's name only; what the items
// are is never read here or sent here. The result is a count too.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { handOverEverything } from "./actions";
import { HandOverDialog, type Taker } from "./hand-over";

/** The count line for one owner, and its hand-over. */
export function PrivateRow({ ownerId, name, count, takers }: { ownerId: string; name: string; count: number; takers: Taker[] }) {
  const [open, setOpen] = useState(false);
  const [said, setSaid] = useState("");
  const router = useRouter();
  return (
    <li className="flex flex-wrap items-center gap-x-3">
      <span>Private items of {name}: {count}</span>
      <Button type="button" variant="ghost" className="min-h-11 px-2 sm:min-h-9" onClick={() => setOpen(true)} aria-label={`Hand over everything of ${name}`}>Hand over everything…</Button>
      {said && <span role="status" className="text-foreground">{said}</span>}
      {open && (
        <HandOverDialog
          subject={`everything of ${name}`} takers={takers} exclude={ownerId}
          what={`Everything ${name} owns here moves to the new owner, including the ${count} private ${count === 1 ? "item" : "items"} you may not see. You are told how many, never which.`}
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
    </li>
  );
}
