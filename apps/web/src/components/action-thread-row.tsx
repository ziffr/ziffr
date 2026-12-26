"use client";
// One row of a list of Questions and tasks that opens in place to show the Action's Thread (GLOSSARY: Action, Thread). The
// Thread is read only when the row is opened (rule 10a); what a person may see of it is decided by the core (readThread).
import { useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { Check, ChevronDown } from "lucide-react";
import { toast } from "sonner";
import { replyToAction, setActionStatus } from "@/app/actions";
import { markTaskDone, readThread } from "@/app/canvas-actions";
import { RelativeTime } from "@/components/relative-time";
import { StatusDot } from "@/components/status";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Textarea } from "@/components/ui/textarea";
import { isActionError, UNEXPECTED } from "@/lib/action-error";
import type { ActionKind, ActionStatus } from "@ziffr/core/types";

type Thread = Awaited<ReturnType<typeof readThread>>;

/** What the core said this person may do with the Action, beside replying. Each is checked again when it is done. */
export type RowActions = { markDone: boolean; close: boolean; reopen: boolean };

/** A row (status, then `children`) that opens to the Thread, a reply field where the person may answer, and the Action's page.
 * With `may` it offers Mark done, Close and Reopen as the Action's page does; `onChanged` is told of every change made here. */
export function ActionThreadRow({ id, status, kind, children, className = "text-sm", may, onChanged }: { id: number; status: ActionStatus; kind?: ActionKind; children: ReactNode; className?: string; may?: RowActions; onChanged?: () => void }) {
  // undefined: not read yet. "failed": the read did not come back. null: there is nothing this person may read.
  const [thread, setThread] = useState<Thread | "failed" | undefined>(undefined);
  const [body, setBody] = useState("");
  const [sending, start] = useTransition();
  const load = () => readThread(id).then(setThread, () => setThread("failed"));
  const read = thread === "failed" ? null : thread;
  const run = (work: () => Promise<unknown>, done: string, not: string) => start(async () => {
    try {
      const r = await work();
      if (isActionError(r)) { toast.error(not, { description: r.error }); return; }
      toast.success(done);
      setBody("");
      await load();
      onChanged?.();
    } catch {
      toast.error(not, { description: UNEXPECTED });
    }
  });
  // The words in the reply box go with it as the task's note, as on the task's page.
  const markDone = () => {
    const form = new FormData();
    form.set("body", body);
    run(() => markTaskDone(id, null, form), "Task done", "Not marked done");
  };
  const size = "h-11 md:h-8 pointer-coarse:h-11";
  const buttons = may && (
    <>
      {may.close && <Button type="button" variant="outline" disabled={sending} className={size} onClick={() => run(() => setActionStatus(id, "closed"), "Closed", "Not closed")}>Close</Button>}
      {may.reopen && <Button type="button" variant="outline" disabled={sending} className={size} onClick={() => run(() => setActionStatus(id, "open"), "Open again", "Not reopened")}>Reopen</Button>}
      {may.markDone && <Button type="button" variant="outline" disabled={sending} className={size} onClick={markDone}><Check aria-hidden /> Mark done</Button>}
    </>
  );
  return (
    // Read afresh on every opening, so a reply made elsewhere shows up.
    <Collapsible onOpenChange={(open) => { if (open) void load(); }}>
      <CollapsibleTrigger className={`group flex min-h-11 w-full cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 rounded py-2 text-left hover:bg-muted/40 ${className}`}>
        <ChevronDown aria-hidden className="size-4 shrink-0 text-muted-foreground transition-transform group-data-[panel-open]:rotate-180" />
        <StatusDot status={read?.status ?? status} kind={kind} />
        {children}
      </CollapsibleTrigger>
      <CollapsibleContent className="pb-3 pl-7 max-sm:pl-0">
        {thread === undefined && <p className="text-xs text-muted-foreground">Loading…</p>}
        {thread === "failed" && <p className="text-xs text-muted-foreground">The Thread did not load. Close the row and open it again.</p>}
        {thread === null && <p className="text-xs text-muted-foreground">This Thread is not available to you.</p>}
        {read && (
          <>
            <p className="text-xs text-muted-foreground"><span className="font-medium text-foreground">{read.asker}</span> {read.kind === "task" ? "assigned this to" : "asked"} <span className="font-medium text-foreground">{read.assignee}</span>, <RelativeTime at={read.createdAt} /></p>
            {read.messages.length === 0 ? <p className="mt-2 text-sm text-muted-foreground">No replies yet.</p> : (
              <ol className="mt-2 space-y-2">
                {read.messages.map((m) => (
                  <li key={m.id} className="border-l-2 border-[var(--border)] pl-3">
                    <div className="text-xs text-muted-foreground"><span className="font-medium text-foreground">{m.author}</span>{m.via && <> via {m.via}</>}, <RelativeTime at={m.createdAt} /></div>
                    <p className="text-sm whitespace-pre-wrap [overflow-wrap:anywhere]">{m.body}</p>
                    {m.correction && <p className="text-xs text-muted-foreground">{m.correction.apply ? "Late value" : "Correction"}: <span className="fig text-foreground">{m.correction.value}</span> ({m.correction.status})</p>}
                  </li>
                ))}
              </ol>
            )}
          </>
        )}
        {read?.mayReply && (
          <form
            className="mt-2 space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              const form = new FormData(e.currentTarget);
              start(async () => {
                try {
                  await replyToAction(id, form);
                  setBody("");
                  await load();
                  onChanged?.();
                } catch {
                  toast.error("Reply not sent", { description: "Open the Action to try again." });
                }
              });
            }}
          >
            <Textarea name="body" rows={2} required aria-label="Reply" placeholder="Reply…" value={body} onChange={(e) => setBody(e.target.value)} className="min-h-14 text-base md:text-sm" />
            <div className="flex flex-wrap justify-end gap-2">{buttons}<Button type="submit" disabled={sending || !body.trim()} className={size}>Reply</Button></div>
          </form>
        )}
        {read && !read.mayReply && buttons && <div className="mt-2 flex flex-wrap justify-end gap-2">{buttons}</div>}
        <Link href={`/actions/${id}`} className="mt-1 inline-flex min-h-11 items-center text-sm underline">{kind === "task" ? "Open the task page" : "Open the question page"}</Link>
      </CollapsibleContent>
    </Collapsible>
  );
}
