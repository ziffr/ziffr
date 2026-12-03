"use client";
// Delete this Workspace, in the Workspace settings (spec 0084 decision 6; GLOSSARY: Workspace Deletion Request). The Owner
// is offered the Workspace Export first, types the Workspace's name and asks; it waits seven days and any Owner
// cancels. The core checks the name and the role again.
import { useState, useTransition } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { shown, unwrap } from "@/lib/action-error";
import { SettingsSection } from "@/components/page-templates";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { cancelWorkspaceDeletion, requestWorkspaceDeletion } from "@/app/settings-actions";

/** The section: for an Owner the way to ask; for an Owner or Admin the day and Cancel while a request waits. */
export function DeleteWorkspace({ name, day, isOwner }: { name: string; day: string | null; isOwner: boolean }) {
  const [pending, start] = useTransition();
  const [typed, setTyped] = useState("");
  const run = (work: () => Promise<unknown>, done: string) => start(async () => {
    try { unwrap(await work()); toast.success(done); setTyped(""); } catch (err) { toast.error("Not done", { description: shown(err) }); }
  });
  if (day) {
    return (
      <SettingsSection title="Delete this Workspace" footer={isOwner ? <Button type="button" disabled={pending} onClick={() => run(() => cancelWorkspaceDeletion(), "The Workspace stays.")}>Cancel deletion</Button> : undefined}>
        <p className="text-sm">Will be deleted on {day}. Until then everything works as before. Owners can take the <Link className="underline" href="/settings/export">Workspace Export</Link> first.</p>
      </SettingsSection>
    );
  }
  if (!isOwner) return null;
  return (
    <form onSubmit={(e) => { e.preventDefault(); run(() => requestWorkspaceDeletion(typed), "Deletion requested. Every Owner is emailed."); }}>
      <SettingsSection title="Delete this Workspace" description="Everything in the Workspace is deleted. People keep their own accounts and can delete them in their profile. It waits seven days, and any Owner can cancel until then." footer={<Button type="submit" variant="destructive" disabled={pending || !typed.trim()}>Delete this Workspace</Button>}>
        <p className="text-sm">First <Link className="underline" href="/settings/export">take the Workspace Export</Link> to keep a copy.</p>
        <Field>
          <FieldLabel htmlFor="delete-workspace-name">Type the Workspace name ({name}) to confirm</FieldLabel>
          <Input id="delete-workspace-name" value={typed} onChange={(e) => setTyped(e.target.value)} maxLength={400} autoComplete="off" />
        </Field>
      </SettingsSection>
    </form>
  );
}
