"use client";
// Delete this Workspace, in the Workspace settings (spec 0084 decision 6; GLOSSARY: Workspace Deletion Request). The Owner
// is offered the Workspace Export first and types the Workspace's name; then asks (it waits seven days and any Owner
// cancels) or chooses Delete now. Either way a warning is confirmed first. The core checks the name and the role again.
import { useState, useTransition } from "react";
import Link from "next/link";
import { Copy } from "lucide-react";
import { toast } from "sonner";
import { isActionError, shown, unwrap } from "@/lib/action-error";
import { useConfirm } from "@/components/confirm-dialog";
import { SettingsSection } from "@/components/page-templates";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { cancelWorkspaceDeletion, deleteWorkspaceNow, requestWorkspaceDeletion } from "@/app/settings-actions";

const TITLE = "Delete this Workspace";
const GONE = "with all its Metrics, values, dashboards and decks, and its key destroyed, so nothing of it can be read again.";
const exportLink = <Link className="underline" href="/settings/export">Workspace Export</Link>;
// The day a request made now would run, written as the page writes a waiting one.
const inSevenDays = () => new Date(Date.now() + 7 * 86_400_000).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** The section: for an Owner the ways to delete; for an Owner or Admin the day while a request waits. */
export function DeleteWorkspace({ name, day, isOwner, heldByPlan = false, planPaidUntil = null }: { name: string; day: string | null; isOwner: boolean; heldByPlan?: boolean; planPaidUntil?: string | null }) {
  const [pending, start] = useTransition();
  const [typed, setTyped] = useState("");
  const { confirm, dialog } = useConfirm();
  const run = (work: () => Promise<unknown>, done: string) => start(async () => {
    try { unwrap(await work()); toast.success(done); setTyped(""); } catch (err) { toast.error("Not done", { description: shown(err) }); }
  });
  // The last Workspace of a plan that is ending may go; what is left of the paid time goes with it.
  const lost = planPaidUntil ? ` This is the last Workspace of your plan, which runs until ${planPaidUntil}. Deleting it loses the rest of the paid time.` : "";
  const ask = async () => {
    if (!(await confirm({
      title: "Delete this Workspace in seven days?",
      description: <>On {inSevenDays()} the Workspace &quot;{name}&quot; will be deleted {GONE} To keep a copy, take the {exportLink} before that day. Until then any Owner can choose Cancel deletion.{lost}</>,
      confirmLabel: "Delete in seven days",
    }))) return;
    run(() => requestWorkspaceDeletion(typed), "Deletion requested. Every Owner is emailed.");
  };
  const deleteNow = async () => {
    if (!(await confirm({
      title: "Delete this Workspace now?",
      description: <>The Workspace &quot;{name}&quot; will be deleted at once {GONE} To keep a copy, take the {exportLink} first. This cannot be cancelled or undone.{lost}</>,
      confirmLabel: "Delete everything now",
    }))) return;
    // Not through `run`: success redirects away, which must not be caught as a failure.
    start(async () => { const r = await deleteWorkspaceNow(typed); if (isActionError(r)) toast.error("Not done", { description: r.error }); });
  };
  const waits = <p className="text-sm">Will be deleted on {day}. Until then everything works as before. Owners can take the {exportLink} first.</p>;
  if (!isOwner) return day ? <SettingsSection title={TITLE}>{waits}</SettingsSection> : null;
  // A running plan: no way to delete is offered, only the way to the plan. A waiting request keeps its Cancel below.
  if (heldByPlan && !day) return (
    <SettingsSection title={TITLE}>
      <p className="text-sm">This is the last Workspace of a running plan. The Billing Owner cancels the plan first; you can delete the Workspace as soon as the plan is cancelled.</p>
      <p><Link href="/settings/plan" className="inline-flex min-h-11 items-center text-sm underline underline-offset-2">Go to Plan and billing</Link></p>
    </SettingsSection>
  );
  // The name stands outside the label, so it can be selected and copied without the field taking the tap.
  const confirmName = (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="min-w-0 text-sm">Workspace name: <span className="font-medium break-words select-all">{name}</span></p>
        <Button type="button" variant="outline" className="max-sm:h-11" aria-label="Copy the Workspace name" onClick={() => {
          const manual = () => { toast.error("Not copied", { description: "Select it and copy by hand." }); };
          if (!navigator.clipboard) return manual();
          void navigator.clipboard.writeText(name).then(() => toast.success("Copied"), manual);
        }}><Copy aria-hidden /> Copy</Button>
      </div>
      <Field>
        <FieldLabel htmlFor="delete-workspace-name">Type the Workspace name to confirm</FieldLabel>
        <Input id="delete-workspace-name" value={typed} onChange={(e) => setTyped(e.target.value)} maxLength={400} autoComplete="off" />
      </Field>
    </>
  );
  const nowButton = <Button type="button" variant={day ? "destructive" : "outline"} className="max-sm:h-11" disabled={pending || !typed.trim()} onClick={deleteNow}>Delete now</Button>;
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (!day && !pending && typed.trim()) void ask(); }}>
      {dialog}
      {day ? (
        <SettingsSection title={TITLE} footer={<>{nowButton}<Button type="button" className="max-sm:h-11" disabled={pending} onClick={() => run(() => cancelWorkspaceDeletion(), "The Workspace stays.")}>Cancel deletion</Button></>}>
          {waits}
          <p className="text-sm">Do not want to wait? Type the name and choose Delete now. That cannot be undone.</p>
          {confirmName}
        </SettingsSection>
      ) : (
        <SettingsSection title={TITLE} description="Everything in the Workspace is deleted. People keep their own accounts and can delete them in their profile. Delete this Workspace waits seven days, and any Owner can cancel until then. Delete now deletes it at once and cannot be undone." footer={<>{nowButton}<Button type="submit" variant="destructive" className="max-sm:h-11" disabled={pending || !typed.trim()}>Delete this Workspace</Button></>}>
          <p className="text-sm">First take the {exportLink} to keep a copy.</p>
          {confirmName}
        </SettingsSection>
      )}
    </form>
  );
}
