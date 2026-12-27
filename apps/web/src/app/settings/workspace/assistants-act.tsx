"use client";
// The Workspace's switch for assistants acting after a yes (spec 0134, ticket #3598; GLOSSARY: Assistants act after a
// yes). Owners and Admins change it; the core checks again. Shown only while AFTER_A_YES_OFFERED.
import { shown, unwrap } from "@/lib/action-error";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { SettingsSection } from "@/components/page-templates";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { setAssistantsActAfterYes } from "@/app/settings-actions";

/** "Assistants act after a yes", with a switch for Owners and Admins and the setting in words for everyone else. */
export function AssistantsActForm({ on, canEdit }: { on: boolean; canEdit: boolean }) {
  const [pending, start] = useTransition();
  const [checked, setChecked] = useState(on);
  const save = () => start(async () => {
    try { unwrap(await setAssistantsActAfterYes(checked)); toast.success("Saved"); } catch (err) { toast.error("Not saved", { description: shown(err) }); }
  });
  const title = "Assistants act after a yes";
  const description = "Connected assistants that a person has allowed to may invite, share or send after that person says yes. Switching it off stops this for everyone’s assistants, including what is still waiting to leave.";
  if (!canEdit) return <SettingsSection title={title} description={description}><p className="text-sm">Assistants acting after a yes is {on ? "on" : "off"}.</p></SettingsSection>;
  return (
    <form onSubmit={(e) => { e.preventDefault(); save(); }}>
      <SettingsSection title={title} description={description} footer={<Button type="submit" className="max-md:min-h-11" disabled={pending || checked === on}>Save</Button>}>
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <Checkbox checked={checked} disabled={pending} onCheckedChange={(v) => setChecked(v === true)} />
          Let assistants act after a person’s yes
        </label>
      </SettingsSection>
    </form>
  );
}
