"use client";
// What a signed-in person can do about a link used on an Action (spec 0085, GLOSSARY: Action link): say it was not them,
// and, for an Owner, reopen a Question that was answered through it. Shown only when the core says they may.
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { allowLinksAgain, reopenLinkedQuestion, reportNotMe } from "@/app/act/action-link-actions";

/** The two buttons, each only when it is offered; the answer shows beneath. */
export function LinkUsed({ actionId, mine, canReopen, off }: { actionId: number; mine: boolean; canReopen: boolean; off: boolean }) {
  const [said, setSaid] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (f: () => Promise<string>) => start(async () => { setSaid(await f().catch(() => "That did not work. Try again.")); });
  return (
    <section className="mt-4 rounded-[var(--radius-card)] border border-dashed border-[var(--border)] p-4 text-sm" aria-label="A link was used here">
      <p className="text-muted-foreground">A link in a message from Ziffr was used on this.</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {mine && !off && <Button type="button" variant="outline" className="max-sm:h-11" disabled={pending} onClick={() => run(() => reportNotMe(actionId))}>This wasn’t me</Button>}
        {mine && off && <Button type="button" variant="outline" className="max-sm:h-11" disabled={pending} onClick={() => run(() => allowLinksAgain())}>Allow links for me again</Button>}
        {canReopen && <Button type="button" variant="outline" className="max-sm:h-11" disabled={pending} onClick={() => run(() => reopenLinkedQuestion(actionId))}>Reopen this Question</Button>}
      </div>
      {said && <p role="status" className="mt-2">{said}</p>}
    </section>
  );
}
