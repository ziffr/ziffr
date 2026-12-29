"use client";
// What an Installation Admin may do with one Workspace, on its own page (spec 0066 and 0084 ticket B6; GLOSSARY: Workspace,
// Trial Workspace, Workspace Limit): change its limit, give a running trial more days, close it or open it again. It holds
// only what the page shows; the core decides and checks again.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { InstallationWorkspace } from "@ziffr/core/installation-workspaces";
import { closeWorkspace, endWorkspaceTrial, extendTrial, reopenWorkspace } from "@/app/installation-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LimitForm } from "../workspace-limits";

/** The actions the Workspace allows, each a button that opens its small form. */
export function WorkspaceActions({ workspace: w, pinned, maxDays }: { workspace: InstallationWorkspace; pinned: boolean; maxDays: number }) {
  // A running trial without a plan of Ziffr Cloud's; the core refuses the rest too.
  const endable = w.kind === "trial" && w.setBy !== "cloud" && !w.closedByAdmin;
  const [open, setOpen] = useState<"limit" | "trial" | "end" | "close" | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {!pinned && <Button type="button" variant="outline" size="sm" aria-expanded={open === "limit"} onClick={() => setOpen(open === "limit" ? null : "limit")}>Change limit</Button>}
        {w.extendable && <Button type="button" variant="outline" size="sm" aria-expanded={open === "trial"} onClick={() => setOpen(open === "trial" ? null : "trial")}>Give more days</Button>}
        {endable && <Button type="button" variant="outline" size="sm" aria-expanded={open === "end"} onClick={() => setOpen(open === "end" ? null : "end")}>End trial now</Button>}
      </div>
      {open === "limit" && !pinned && <LimitForm row={w} onSaved={() => setOpen(null)} />}
      {open === "trial" && w.extendable && <ExtendForm workspace={w} maxDays={maxDays} onDone={() => setOpen(null)} />}
      {open === "end" && endable && <EndTrialForm workspace={w} onDone={() => setOpen(null)} />}
      {pinned && !w.extendable && !endable && <p className="text-muted-foreground">Nothing can be changed here: Workspace Limits are set by Ziffr Cloud, and this is no running trial.</p>}
      <div className="flex flex-wrap gap-2 border-t border-border pt-3">
        {w.closedByAdmin
          ? <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => start(async () => {
            const r = await reopenWorkspace(w.workspaceId);
            if ("error" in r) { toast.error("Not done", { description: r.error }); return; }
            toast.success(r.message ?? "Done.");
            router.refresh();
          })}>Reopen</Button>
          : <Button type="button" variant="outline" size="sm" aria-expanded={open === "close"} onClick={() => setOpen(open === "close" ? null : "close")}>Close</Button>}
      </div>
      {open === "close" && !w.closedByAdmin && <CloseForm workspace={w} onDone={() => setOpen(null)} />}
    </div>
  );
}

/** The submit of a form on this page: runs the action, says what came of it, closes the form and refreshes the page. */
function useFormAction(run: () => Promise<{ error: string } | { message?: string }>, onDone: () => void) {
  const [pending, start] = useTransition();
  const router = useRouter();
  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      const r = await run();
      if ("error" in r) { toast.error("Not done", { description: r.error }); return; }
      toast.success(r.message ?? "Done.");
      onDone();
      router.refresh();
    });
  };
  return { pending, onSubmit };
}

/** Closing a Workspace: whom its members are told to ask. Their data is kept, and it can be reopened at any time. */
function CloseForm({ workspace: w, onDone }: { workspace: InstallationWorkspace; onDone: () => void }) {
  const [contact, setContact] = useState("");
  const { pending, onSubmit } = useFormAction(() => closeWorkspace(w.workspaceId, contact), onDone);
  return (
    <form className="space-y-2" onSubmit={onSubmit}>
      <label className="block text-xs">
        <span className="mb-1 block">Members are told to ask</span>
        <Input value={contact} onChange={(e) => setContact(e.target.value)} maxLength={120} placeholder="Name or address" className="max-w-sm" />
      </label>
      <Button type="submit" size="sm" disabled={pending || !contact.trim()}>{pending ? "Closing…" : "Close the Workspace"}</Button>
      <p className="max-w-[62ch] text-xs text-muted-foreground">Nobody can sign in to it, and its links, mail, Feeds and Webhooks stop. Everything in it is kept, and you can reopen it. Its Owners get an email.</p>
    </form>
  );
}

/** Ending a running trial now: the name typed, since it cannot be taken back. */
function EndTrialForm({ workspace: w, onDone }: { workspace: InstallationWorkspace; onDone: () => void }) {
  const [name, setName] = useState("");
  const { pending, onSubmit } = useFormAction(() => endWorkspaceTrial(w.workspaceId, name), onDone);
  return (
    <form className="space-y-2" onSubmit={onSubmit}>
      <label className="block text-xs">
        <span className="mb-1 block">Type the name to confirm: {w.name}</span>
        <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={300} autoComplete="off" className="max-w-sm" />
      </label>
      <Button type="submit" size="sm" variant="destructive" disabled={pending || name.trim() !== w.name.trim()}>{pending ? "Ending…" : "End the trial"}</Button>
      <p className="max-w-[62ch] text-xs text-muted-foreground">The trial ends as it would on its last day, and cannot be given more days afterwards. Its Owner is told first. Where trials are not kept, the Workspace closes, its keys and links stop, and it is deleted after the grace days. Where they are kept and there is no room to open it, it is held.</p>
    </form>
  );
}

/** Days to add to a running trial. */
function ExtendForm({ workspace: w, maxDays, onDone }: { workspace: InstallationWorkspace; maxDays: number; onDone: () => void }) {
  const [days, setDays] = useState("7");
  const { pending, onSubmit } = useFormAction(() => extendTrial(w.workspaceId, days), onDone);
  return (
    <form className="space-y-2" onSubmit={onSubmit}>
      <div className="flex flex-wrap items-end gap-2">
        <label className="text-xs">
          <span className="mb-1 block">Days to add</span>
          <Input inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value)} maxLength={3} className="w-28" />
        </label>
        <Button type="submit" size="sm" disabled={pending || !days.trim()}>{pending ? "Saving…" : "Add days"}</Button>
      </div>
      <p className="max-w-[62ch] text-xs text-muted-foreground">A trial can end at most {maxDays} days from today. Its reminders are sent again before the new end.</p>
    </form>
  );
}
