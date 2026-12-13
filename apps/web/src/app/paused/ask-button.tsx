"use client";
// The one button of the paused page. The core decides; this only asks and says what came back.
import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { shown, unwrap } from "@/lib/action-error";
import { askToLookAgain } from "./actions";

/** Asks the Organisation's Admins to look at the pause again. */
export function AskButton({ organisationId }: { organisationId: string }) {
  const [pending, start] = useTransition();
  return (
    <Button type="button" variant="outline" className="h-11 w-full md:w-auto" disabled={pending} onClick={() => start(async () => {
      try {
        unwrap(await askToLookAgain(organisationId));
        toast.success("The Organisation Admins have your message");
      } catch (err) {
        toast.error("That did not work", { description: shown(err) });
      }
    })}>Ask the Admins to look again</Button>
  );
}
