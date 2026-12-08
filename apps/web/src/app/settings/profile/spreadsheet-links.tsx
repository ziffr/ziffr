"use client";
// The person's own Spreadsheet Links (spec 0092; GLOSSARY: Spreadsheet Link): name, the Metrics they still see, made and
// last read, and Revoke, which ends one at once. The address itself is never shown again.
import Link from "next/link";
import { useTransition } from "react";
import { toast } from "sonner";
import { revokeSpreadsheetLink } from "@/app/spreadsheet-link-actions";
import { SettingsSection } from "@/components/page-templates";
import { Button } from "@/components/ui/button";
import { shown, unwrap } from "@/lib/action-error";
import { formatDate } from "@ziffr/core/format";
import type { SpreadsheetLink } from "@ziffr/core/spreadsheet-links";

/** "Your Spreadsheet Links", each with Revoke. */
export function MySpreadsheetLinks({ links }: { links: SpreadsheetLink[] }) {
  const [pending, start] = useTransition();
  const revoke = (l: SpreadsheetLink) => start(async () => {
    try { unwrap(await revokeSpreadsheetLink(l.id)); toast.success(`${l.name} revoked`); } catch (err) { toast.error("Not done", { description: shown(err) }); }
  });
  return (
    <SettingsSection id="spreadsheet-links" title="Your Spreadsheet Links" description="Private addresses that give a spreadsheet your numbers in this Workspace. Anyone with an address sees what it shows, so revoke one that may have reached someone else.">
      {links.length === 0 ? (
        <p className="text-sm text-muted-foreground">You have none. Tick Metrics in the <Link href="/metrics" className="underline underline-offset-4">Metrics list</Link> and press Use in a spreadsheet.</p>
      ) : (
        <ul className="divide-y divide-border text-sm">
          {links.map((l) => (
            <li key={l.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2 first:pt-0 last:pb-0">
              <div className="min-w-0 flex-1 basis-48 [overflow-wrap:anywhere]">
                <p className="font-medium">{l.name}</p>
                <p>{l.metrics.length ? l.metrics.map((m) => m.name).join(", ") : "No Metric you still see"}</p>
                <p className="text-muted-foreground">Made {formatDate(l.madeAt)} · {l.lastReadAt ? `last read ${formatDate(l.lastReadAt)}` : "never read"}</p>
              </div>
              <Button type="button" variant="outline" className="ml-auto min-h-11 sm:min-h-9" aria-label={`Revoke ${l.name}`} disabled={pending} onClick={() => revoke(l)}>Revoke</Button>
            </li>
          ))}
        </ul>
      )}
    </SettingsSection>
  );
}
