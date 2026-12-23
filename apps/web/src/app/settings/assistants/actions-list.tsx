"use client";
// What the person's assistants did after a spoken yes (spec 0134, section 8; GLOSSARY: Assistant Proposal): the list no assistant can
// read or remove, with Stop or Undo and "This was not me". Each only happens on a press, never by opening a link.
import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/confirm-dialog";
import { assistantWasNotMe, undoAssistantChange } from "@/app/assistant-actions";
import { shown, unwrap } from "@/lib/action-error";
import type { AssistantAction } from "@ziffr/core/assistant-held";

const when = (iso: string) => `${new Date(iso).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" })} UTC`;
const STATE = { held: "Not sent yet", done: "Done", stopped: "Stopped", failed: "Not done", undone: "Undone" } as const;

/** The list; renders nothing while there is nothing to show. */
export function AssistantActions({ actions }: { actions: AssistantAction[] }) {
  const [pending, start] = useTransition();
  const { confirm, dialog } = useConfirm();
  if (!actions.length) return null;
  const undo = (a: AssistantAction) => start(async () => {
    try { toast.success(unwrap(await undoAssistantChange(a.id))); } catch (e) { toast.error("Not done", { description: shown(e) }); }
  });
  const notMe = async (a: AssistantAction) => {
    if (!(await confirm({ title: "This was not you?", description: `Ziffr stops everything from ${a.assistant} that has not left, undoes what it can of the last 24 hours, and takes away its permission to act after a yes.`, confirmLabel: "This was not me" }))) return;
    start(async () => {
      try {
        const n = unwrap(await assistantWasNotMe(a.id));
        toast.success(`${n.stopped} stopped, ${n.undone} undone${n.pending ? `, ${n.pending} being done right now and not undone yet` : ""}. Disconnect the assistant if you did not connect it.`);
      } catch (e) { toast.error("Not done", { description: shown(e) }); }
    });
  };
  return (
    <section className="space-y-3">
      <h2 className="text-[length:var(--text-base)] font-medium">What your assistants did</h2>
      <p className="text-sm text-muted-foreground">Changes made after your spoken yes, in the last 30 days.</p>
      <ul className="space-y-3">
        {actions.map((a) => (
          <li key={a.id} className="min-w-0 rounded-[var(--radius-card)] border border-border p-3 text-sm">
            <p className="break-words">{a.what}</p>
            <p className="text-muted-foreground break-words">
              {a.state === "failed" && a.canUndo ? "Not certain" : STATE[a.state]}
              {a.heldUntil ? `, leaves ${when(a.heldUntil)}` : ""} · {a.assistant} · {when(a.at)}
            </p>
            {a.why && <p className="break-words">{a.why}</p>}
            <div className="mt-2 flex flex-wrap gap-2">
              {a.canUndo && <Button type="button" variant="outline" className="max-md:min-h-11" disabled={pending} onClick={() => undo(a)}>{a.state === "held" ? "Stop" : "Undo"}</Button>}
              <Button type="button" variant="ghost" className="max-md:min-h-11" disabled={pending} onClick={() => notMe(a)}>This was not me</Button>
            </div>
          </li>
        ))}
      </ul>
      {dialog}
    </section>
  );
}
