"use client";
// The Workspace's switch for sending a value without being asked (spec 0077, ticket #1550; GLOSSARY: Quick add).
// Owners and Admins change it; the core checks again.
import { shown, unwrap } from "@/lib/action-error";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { SettingsSection } from "@/components/page-templates";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { setQuickAdd } from "@/app/settings-actions";

/** "Quick add", with a switch for Owners and Admins and the setting in words for everyone else. */
export function QuickAddForm({ on, canEdit }: { on: boolean; canEdit: boolean }) {
  const [pending, start] = useTransition();
  const [checked, setChecked] = useState(on);
  const save = () => start(async () => {
    try { unwrap(await setQuickAdd(checked)); toast.success("Saved"); } catch (err) { toast.error("Not saved", { description: shown(err) }); }
  });
  const title = "Quick add";
  const description = "People send a value without being asked, by chat, email or the home page, for the Metrics they submit to. Switching it off does not change replies to requests, or what programs and assistants send by the API.";
  if (!canEdit) return <SettingsSection title={title} description={description}><p className="text-sm">Sending values without being asked is {on ? "on" : "off"}.</p></SettingsSection>;
  return (
    <form onSubmit={(e) => { e.preventDefault(); save(); }}>
      <SettingsSection title={title} description={description} footer={<Button type="submit" disabled={pending || checked === on}>Save</Button>}>
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <Checkbox checked={checked} disabled={pending} onCheckedChange={(v) => setChecked(v === true)} />
          Let people send values without being asked
        </label>
      </SettingsSection>
    </form>
  );
}
