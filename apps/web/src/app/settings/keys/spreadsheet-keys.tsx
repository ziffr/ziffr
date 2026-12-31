"use client";
// The keys of Spreadsheet Sources (spec 0147; GLOSSARY: Spreadsheet Source), for Owners and Admins beside the Access
// Keys: whose each is, made, used and until when, and Revoke. Never the Source's name or anything in it.
import { useTransition } from "react";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { revokeSpreadsheetKeyOfWorkspace } from "@/app/key-actions";
import { SettingsSection } from "@/components/page-templates";
import { Button } from "@/components/ui/button";
import { shown, unwrap } from "@/lib/action-error";
import { formatDate } from "@ziffr/core/format";
import type { SpreadsheetKeyRow } from "@ziffr/core/spreadsheet-sources";

/** The keys that still work, each with a Revoke button. */
export function SpreadsheetKeys({ keys, people }: { keys: SpreadsheetKeyRow[]; people: Record<string, string> }) {
  const [pending, start] = useTransition();
  const revoke = (id: string, person: string) => start(async () => {
    try { unwrap(await revokeSpreadsheetKeyOfWorkspace(id)); toast.success(`${person}'s key revoked`); } catch (err) { toast.error("Not done", { description: shown(err) }); }
  });
  return (
    <SettingsSection title="Keys for spreadsheet files" description="Keys a person's workflow hands their spreadsheet files over with. What a file holds is their own.">
      <ul className="divide-y divide-border text-sm">
        {keys.map((k) => {
          const person = people[k.personId] ?? "A former member";
          return (
            <li key={k.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2 first:pt-0 last:pb-0">
              <span className="min-w-0 font-medium [overflow-wrap:anywhere]">{person}</span>
              <span className="text-muted-foreground">made {formatDate(k.createdAt)}</span>
              <span className="text-muted-foreground">{k.lastUsedAt ? `last used ${formatDate(k.lastUsedAt)}` : "never used"}</span>
              <span className="text-muted-foreground">ends {formatDate(k.endsOn)}</span>
              <Button type="button" variant="ghost" size="icon" className="ml-auto text-muted-foreground max-md:size-11" aria-label={`Revoke ${person}'s spreadsheet file key`} disabled={pending} onClick={() => revoke(k.id, person)}><Trash2 aria-hidden /></Button>
            </li>
          );
        })}
      </ul>
    </SettingsSection>
  );
}
