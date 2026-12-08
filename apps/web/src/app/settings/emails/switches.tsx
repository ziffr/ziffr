"use client";
// The switches of the Emails page (GLOSSARY: Emails, Prompt, Usage Digest): requests for numbers by email and the
// Owners' monthly email about unused items. Each is saved as soon as it changes, and only ever for the person using it.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Checkbox } from "@/components/ui/checkbox";
import { shown, unwrap } from "@/lib/action-error";
import { setEmailReminders, setUsageDigestOn } from "@/app/settings-actions";

/** One tick with its words, saved at once and put back when saving fails. */
function Tick({ on, canEdit, title, about, save, saved }: { on: boolean; canEdit: boolean; title: string; about: string; save: (next: boolean) => Promise<unknown>; saved: [on: string, off: string] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [ticked, setTicked] = useState(on);
  return (
    <label className="flex min-h-11 items-start gap-3 text-sm">
      <Checkbox className="mt-0.5" checked={ticked} disabled={pending || !canEdit} onCheckedChange={(next) => {
        setTicked(next);
        start(async () => {
          try { await save(next); toast.success(next ? saved[0] : saved[1]); router.refresh(); }
          catch (e) { setTicked(!next); toast.error("Not saved", { description: shown(e) }); }
        });
      }} />
      <span>{title}<span className="block text-muted-foreground">{about}</span></span>
    </label>
  );
}

/** Requests for numbers and their reminders by email, in this Workspace. */
export function RequestsSwitch({ on, canEdit }: { on: boolean; canEdit: boolean }) {
  return <Tick on={on} canEdit={canEdit} title="Requests for numbers and reminders" saved={["You get them by email again", "No more requests by email"]}
    about="This workspace. Switch them off and the people who need your numbers are told. Only you can switch them on again."
    save={async (next) => unwrap(await setEmailReminders(next))} />;
}

/** The monthly email to Owners about unused Metrics, dashboards and decks. */
export function UsageDigest({ on, canEdit }: { on: boolean; canEdit: boolean }) {
  return <Tick on={on} canEdit={canEdit} title="Unused items, once a month" saved={["You get the monthly email again", "Stopped"]}
    about="Names metrics, dashboards and decks nobody opens. Owners only. All your workspaces."
    save={async (next) => unwrap(await setUsageDigestOn(next))} />;
}
