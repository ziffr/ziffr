"use client";
// Accept and decline for one offered Workspace (GLOSSARY: Workspace Transfer). Accepting asks once more; the core decides.
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { shown, unwrap } from "@/lib/action-error";
import { acceptTransfer, declineTransfer } from "./actions";

/** The two answers to one offer. */
export function AnswerTransfer({ id, name, organisation }: { id: string; name: string; /** The Organisation that receives it: an Admin of several must not guess. */ organisation: { id: string; name: string } }) {
  const [pending, start] = useTransition();
  const [sure, setSure] = useState(false);
  const run = (what: () => Promise<unknown>, done: string) => start(async () => {
    try {
      await what();
      toast.success(done);
    } catch (err) {
      toast.error("That did not work", { description: shown(err) });
    }
    setSure(false);
  });
  return (
    <div className="flex flex-col gap-2 md:flex-row md:items-center">
      {sure ? (
        <>
          <p className="break-words">{name} will belong to {organisation.name}, and its rules will apply.</p>
          <Button type="button" className="h-11 w-full md:h-9 md:w-auto" disabled={pending} onClick={() => run(async () => unwrap(await acceptTransfer(id, organisation.id)), "Accepted")}>Yes, move it here</Button>
          <Button type="button" variant="outline" className="h-11 w-full md:h-9 md:w-auto" disabled={pending} onClick={() => setSure(false)}>Cancel</Button>
        </>
      ) : (
        <>
          <Button type="button" className="h-11 w-full md:h-9 md:w-auto" disabled={pending} onClick={() => setSure(true)}>Accept</Button>
          <Button type="button" variant="outline" className="h-11 w-full md:h-9 md:w-auto" disabled={pending} onClick={() => run(async () => unwrap(await declineTransfer(id, organisation.id)), "Declined")}>Decline</Button>
        </>
      )}
    </div>
  );
}
