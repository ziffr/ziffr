"use client";
// Spreadsheet Links of the Workspace (spec 0092; GLOSSARY: Spreadsheet Link), for Owners and Admins: who has one, made
// and last read, never the address, its name or its Metrics, and Revoke. The Owner's switch ends them all.
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { revokeSpreadsheetLink, setSpreadsheetLinks } from "@/app/spreadsheet-link-actions";
import { useConfirm } from "@/components/confirm-dialog";
import { SettingsSection } from "@/components/page-templates";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { shown, unwrap } from "@/lib/action-error";
import { formatDate } from "@ziffr/core/format";
import type { SpreadsheetLinkHolder } from "@ziffr/core/spreadsheet-links";

/** The switch (an Owner changes it, an Admin reads it) and the list of who has a link. */
export function SpreadsheetLinks({ on, links, isOwner }: { on: boolean; links: SpreadsheetLinkHolder[]; isOwner: boolean }) {
  const [pending, start] = useTransition();
  const [checked, setChecked] = useState(on);
  const { confirm, dialog } = useConfirm();
  const run = (f: () => Promise<unknown>, done: string, undo?: () => void) => start(async () => {
    try { unwrap(await f()); toast.success(done); } catch (err) { undo?.(); toast.error("Not done", { description: shown(err) }); }
  });
  const flip = async (next: boolean) => {
    if (!next && !(await confirm({ title: "Switch Spreadsheet Links off?", description: "Every address of this Workspace ends for good. Switching them on again brings none back.", confirmLabel: "Switch off" }))) return;
    setChecked(next);
    run(() => setSpreadsheetLinks(next), next ? "Spreadsheet Links are on" : "Spreadsheet Links are off", () => setChecked(!next));
  };
  return (
    <SettingsSection title="Spreadsheet Links" description="Whether people can read values of Metrics they see into Google Sheets or Excel by a private address, and who has one. Switching them off ends every address.">
      {isOwner ? (
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <Checkbox checked={checked} disabled={pending} onCheckedChange={(v) => void flip(v === true)} />
          Allow Spreadsheet Links in this Workspace
        </label>
      ) : <p className="text-sm">Spreadsheet Links are {on ? "on" : "off"}. Only an Owner changes this.</p>}
      {links.length === 0 ? <p className="text-sm text-muted-foreground">Nobody has one.</p> : (
        <ul className="divide-y divide-border text-sm">
          {links.map((l) => (
            <li key={l.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2 first:pt-0 last:pb-0">
              <span className="min-w-0 font-medium [overflow-wrap:anywhere]">{l.person}</span>
              <span className="text-muted-foreground">made {formatDate(l.madeAt)}</span>
              <span className="text-muted-foreground">{l.lastReadAt ? `last read ${formatDate(l.lastReadAt)}` : "never read"}</span>
              <Button type="button" variant="ghost" size="icon" className="ml-auto text-muted-foreground max-md:size-11" aria-label={`Revoke ${l.person}'s Spreadsheet Link`} disabled={pending} onClick={() => run(() => revokeSpreadsheetLink(l.id), `${l.person}'s Spreadsheet Link revoked`)}><Trash2 aria-hidden /></Button>
            </li>
          ))}
        </ul>
      )}
      {dialog}
    </SettingsSection>
  );
}
