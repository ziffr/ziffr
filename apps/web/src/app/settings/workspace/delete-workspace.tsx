"use client";
// Delete this Workspace, in the Workspace settings (spec 0084 decision 6; GLOSSARY: Workspace Deletion Request). One
// entry, one dialog: the Owner is offered the Workspace Export first, types the Workspace's name, then chooses Cancel,
// Delete on a day (it waits seven days and any Owner cancels) or Delete now (at once, with no way back). The core
// checks the name, the attempt cap and the role again; this file only arranges the screen and the words.
import { useState, useTransition } from "react";
import Link from "next/link";
import { Copy } from "lucide-react";
import { toast } from "sonner";
import { isActionError, shown, unwrap } from "@/lib/action-error";
import { SettingsSection } from "@/components/page-templates";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { cancelWorkspaceDeletion, deleteWorkspaceNow, requestWorkspaceDeletion } from "@/app/settings-actions";

const TITLE = "Delete this Workspace";
const exportLink = <Link className="underline" href="/settings/export">Workspace Export</Link>;
// The day a request made now would run, written as the dialog's button says it (no year: it is always within a week).
const inSevenDays = () => new Date(Date.now() + 7 * 86_400_000).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });
// The same test the server makes (its own check still runs): exact letters, spaces at the ends ignored.
const sameName = (typed: string, name: string) => !!name.trim() && typed.trim().normalize("NFC") === name.trim().normalize("NFC");

/** The section: for an Owner the ways to delete; for an Owner or Admin the day while a request waits. */
export function DeleteWorkspace({ name, day, isOwner, heldByPlan = false, planPaidUntil = null }: { name: string; day: string | null; isOwner: boolean; heldByPlan?: boolean; planPaidUntil?: string | null }) {
  const [pending, start] = useTransition();
  const [typed, setTyped] = useState("");
  const [open, setOpen] = useState(false);
  const run = (work: () => Promise<unknown>, done: string) => start(async () => {
    try { unwrap(await work()); toast.success(done); setTyped(""); } catch (err) { toast.error("Not done", { description: shown(err) }); }
  });
  // The last Workspace of a plan that is ending may go; what is left of the paid time goes with it.
  const lost = planPaidUntil ? ` This is the last Workspace of your plan, which runs until ${planPaidUntil}. Deleting it loses the rest of the paid time.` : "";
  const requestOnDate = () => { setOpen(false); run(() => requestWorkspaceDeletion(typed), "Deletion requested. Every Owner is emailed."); };
  // Not through `run`: success redirects away, which must not be caught as a failure.
  const deleteNow = () => { setOpen(false); start(async () => { const r = await deleteWorkspaceNow(typed); if (isActionError(r)) toast.error("Not done", { description: r.error }); }); };
  const waits = <p className="text-sm">Will be deleted on {day}. Until then everything works as before. Owners can take the {exportLink} first.</p>;
  if (!isOwner) return day ? <SettingsSection title={TITLE}>{waits}</SettingsSection> : null;
  // A running plan: no way to delete is offered, only the way to the plan. A waiting request keeps its Cancel below.
  if (heldByPlan && !day) return (
    <SettingsSection title={TITLE}>
      <p className="text-sm">This is the last Workspace of a running plan. The Billing Owner cancels the plan first; you can delete the Workspace as soon as the plan is cancelled.</p>
      <p><Link href="/settings/plan" className="inline-flex min-h-11 items-center text-sm underline underline-offset-2">Go to Plan and billing</Link></p>
    </SettingsSection>
  );
  const matches = sameName(typed, name);
  const onDay = inSevenDays();
  const opener = <Button type="button" variant="destructive" className="max-sm:h-11" disabled={pending} onClick={() => setOpen(true)}>{day ? "Delete now" : "Delete this Workspace"}</Button>;
  const dialog = (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) setTyped(""); }}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader className="min-w-0 break-words">
          <DialogTitle>Delete this Workspace?</DialogTitle>
          <DialogDescription>
            The Workspace &quot;{name}&quot; is deleted with all its Metrics, values, dashboards and decks, and its key is destroyed, so nothing of it can be read again. To keep a copy, take the {exportLink} first.{lost}
          </DialogDescription>
        </DialogHeader>
        {/* The name stands outside the label, so it can be selected and copied without the field taking the tap. */}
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
          <Input id="delete-workspace-name" className="text-base" value={typed} onChange={(e) => setTyped(e.target.value)} maxLength={400} autoComplete="off" />
        </Field>
        <div className="flex flex-col gap-4">
          {!day && (
            <div className="flex flex-col gap-1">
              <Button type="button" variant="outline" className="min-h-11 w-full whitespace-normal" disabled={pending || !matches} onClick={requestOnDate}>Delete on {onDay}</Button>
              <p className="text-sm text-muted-foreground">Until then any Owner can cancel the deletion.</p>
            </div>
          )}
          <div className="flex flex-col gap-1">
            <Button type="button" className="min-h-11 w-full bg-destructive text-background shadow-none [text-shadow:none] hover:bg-destructive/90" disabled={pending || !matches} onClick={deleteNow}>Delete now</Button>
            <p className="text-sm text-muted-foreground">This cannot be undone.</p>
          </div>
          <Button type="button" variant="outline" className="min-h-11 w-full" onClick={() => setOpen(false)}>Cancel</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
  return (
    <>
      {dialog}
      {day ? (
        <SettingsSection title={TITLE} footer={<>{opener}<Button type="button" className="max-sm:h-11" disabled={pending} onClick={() => run(() => cancelWorkspaceDeletion(), "The Workspace stays.")}>Cancel deletion</Button></>}>
          {waits}
          <p className="text-sm">Do not want to wait? Choose Delete now. That cannot be undone.</p>
        </SettingsSection>
      ) : (
        <SettingsSection title={TITLE} description="Everything in the Workspace is deleted. People keep their own accounts and can delete them in their profile. You choose in the next step: delete it on a day a week from now, which any Owner can cancel until then, or delete it now, which cannot be undone." footer={opener}>
          <p className="text-sm">First take the {exportLink} to keep a copy.</p>
        </SettingsSection>
      )}
    </>
  );
}
