"use client";
// View Links of the Workspace (spec 0095; GLOSSARY: View Link), for Owners and Admins: what goes out, who made it and
// until when, and Revoke. It draws only what the core sent: no address, and no name or label the person may not see.
import { useTransition } from "react";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { revokeWorkspaceViewLink } from "@/app/view-link-actions";
import { useConfirm } from "@/components/confirm-dialog";
import { SettingsSection } from "@/components/page-templates";
import { Button } from "@/components/ui/button";
import { shown, unwrap } from "@/lib/action-error";
import { formatDate } from "@ziffr/core/format";
import type { WorkspaceViewLink } from "@ziffr/core/workspace-view-links";

/** The list of live View Links, each with Revoke where the person may. */
export function WorkspaceViewLinks({ links }: { links: WorkspaceViewLink[] }) {
  const [pending, start] = useTransition();
  const { confirm, dialog } = useConfirm();
  const revoke = async (id: number, what: string) => {
    if (!(await confirm({ title: "Revoke this View Link?", description: `${what} stops being visible through it, at once and for good.`, confirmLabel: "Revoke" }))) return;
    start(async () => {
      try { unwrap(await revokeWorkspaceViewLink(id)); toast.success("View Link revoked"); } catch (err) { toast.error("Not revoked", { description: shown(err) }); }
    });
  };
  return (
    <SettingsSection title="View Links" description="Links that show a dashboard or deck to people outside the team. A name you don't see here belongs to something that is not shared with you.">
      {links.length === 0 ? <p className="text-sm text-muted-foreground">There are none.</p> : (
        <ul className="divide-y divide-border text-sm">
          {links.map((l) => {
            const what = l.name ?? (l.kind === "deck" ? "A deck" : "A dashboard");
            return (
              <li key={l.id} className="flex items-center gap-3 py-2 first:pt-0 last:pb-0">
                <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                  <span className="block font-medium">{what}{l.label ? ` · ${l.label}` : ""}</span>
                  <span className="block text-muted-foreground">by {l.maker}, ends {formatDate(l.expiresAt)}{l.mayRevoke ? "" : ". Only an Owner can revoke it"}</span>
                </div>
                {l.mayRevoke && <Button type="button" variant="ghost" size="icon" className="shrink-0 text-muted-foreground max-md:size-11" aria-label={`Revoke ${l.maker}'s View Link to ${l.name ?? (l.kind === "deck" ? "a deck" : "a dashboard")}`} disabled={pending} onClick={() => void revoke(l.id, what)}><Trash2 aria-hidden /></Button>}
              </li>
            );
          })}
        </ul>
      )}
      {dialog}
    </SettingsSection>
  );
}
