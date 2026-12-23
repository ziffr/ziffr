"use client";
// Remind on one missing cell of a Hierarchy (spec 0131; GLOSSARY: Due Date): the server decides again who may remind
// and who is reminded; this only says what happened.
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { remindCell } from "@/app/hierarchy-remind-actions";
import { Button } from "@/components/ui/button";
import { isActionError } from "@/lib/action-error";

/** Sends the reminder, then rests: the core keeps ten minutes between two. */
export function RemindButton({ itemId, numberId, period, label }: { itemId: string; numberId: string; period: string; label: string }) {
  const [pending, start] = useTransition();
  const [done, setDone] = useState(false);
  const press = () => start(async () => {
    const r = await remindCell({ itemId, numberId, period });
    if (isActionError(r)) { toast.error("Not reminded", { description: r.error }); return; }
    if (!r.asked) { toast.error("Not reminded", { description: "They were reminded a moment ago, or cannot be reached." }); return; }
    setDone(true);
  });
  return (
    <Button type="button" variant="outline" className="max-sm:h-11 max-sm:w-full" disabled={pending || done} onClick={press}>
      {done ? "Reminded" : "Remind"}<span className="sr-only">: {label}</span>
    </Button>
  );
}
