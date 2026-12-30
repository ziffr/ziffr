"use client";
// An assistant connected before the person had a Workspace (spec 0134, GLOSSARY: Assistant Connection). Connected assistants
// is a Workspace page, so First Steps shows it, and so does that page for someone who has only their practice workspace. Only the person's own names and ids.
import { useTransition } from "react";
import { useConfirm } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import { formatDate } from "@ziffr/core/format";
import { disconnectWaiting } from "./waiting-assistants-actions";

/** One line and a confirmed Disconnect button for each assistant still waiting to make the first Workspace. */
export function WaitingAssistants({ assistants, className = "layout-public mt-4 mb-4" }: { assistants: { id: string; name: string; expiresOn: string }[]; className?: string }) {
  const [pending, start] = useTransition();
  const { confirm, dialog } = useConfirm();
  const disconnect = async (a: { id: string; name: string }) => {
    if (!(await confirm({ title: `Disconnect ${a.name}?`, description: "It stops working at once. You can connect it again from the assistant.", confirmLabel: "Disconnect" }))) return;
    const form = new FormData();
    form.set("connection", a.id);
    start(() => disconnectWaiting(form));
  };
  return (
    <section aria-label="Connected assistants" className={`${className} space-y-2`}>
      {assistants.map((a) => (
        <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-control)] border border-border p-3">
          <p className="min-w-0 flex-1 basis-52 text-sm break-words">“{a.name}” is connected and can create your first Workspace, after you say yes. It ends on <span className="whitespace-nowrap">{formatDate(a.expiresOn)}</span>.</p>
          <Button type="button" variant="outline" size="sm" className="max-md:min-h-11" disabled={pending} onClick={() => disconnect(a)}>Disconnect</Button>
        </div>
      ))}
      {dialog}
    </section>
  );
}
