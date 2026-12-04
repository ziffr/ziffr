"use client";
// The Workspace's switch for letting other Workspaces of its Organisation offer it Metrics (spec 0088, ticket #1992;
// GLOSSARY: Accepts Offers, Offer). Only an Owner changes it; the core checks again. Switching it off ends every Offer.
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { shown, unwrap } from "@/lib/action-error";
import { SettingsSection } from "@/components/page-templates";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { setAcceptsOffers } from "@/app/settings-actions";

/** "Accepts Offers", with a switch for the Owner and the setting in words for everyone else. */
export function AcceptsOffersForm({ on, canEdit }: { on: boolean; canEdit: boolean }) {
  const [pending, start] = useTransition();
  const [checked, setChecked] = useState(on);
  const save = () => start(async () => {
    try {
      const done = unwrap(await setAcceptsOffers(checked));
      toast.success(!checked && done.ended > 0 ? `Saved. ${done.ended} ${done.ended === 1 ? "Offer" : "Offers"} ended.` : "Saved");
    } catch (err) { toast.error("Not saved", { description: shown(err) }); }
  });
  const title = "Accepts Offers";
  const description = "Lets other Workspaces of your Organisation offer this one chosen Metrics. People here can then read the numbers, never change them. Off by default. Switching it off ends every Offer to this Workspace at once; an Offer that has ended never comes back, it has to be made again.";
  const note = "What this does not stop: a person who may see an offered number can still read it out, take a screenshot or copy it into another document, and its owner can send a Snapshot of it by hand.";
  if (!canEdit) return <SettingsSection title={title} description={description}><p className="text-sm">Offers to this Workspace are {on ? "accepted" : "not accepted"}. Only an Owner changes this.</p></SettingsSection>;
  return (
    <form onSubmit={(e) => { e.preventDefault(); save(); }}>
      <SettingsSection title={title} description={description} footer={<Button type="submit" disabled={pending || checked === on}>Save</Button>}>
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <Checkbox checked={checked} disabled={pending} onCheckedChange={(v) => setChecked(v === true)} />
          Accept Offers from other Workspaces of my Organisation
        </label>
        {on && !checked && <p className="mt-2 text-sm">Saving ends every Offer to this Workspace.</p>}
        <p className="mt-2 text-sm text-muted-foreground">{note}</p>
      </SettingsSection>
    </form>
  );
}
