"use client";
// Who has a Calendar Link in the Workspace (spec 0027, ticket #243; GLOSSARY: Calendar Link), for Owners and Admins:
// name, made and last fetched, never the address, and Revoke, which ends it at once.
import { useTransition } from "react";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { shown, unwrap } from "@/lib/action-error";
import { revokeCalendarLink } from "@/app/calendar-link-actions";
import { SettingsSection } from "@/components/page-templates";
import { Button } from "@/components/ui/button";
import type { CalendarLinkListed } from "@ziffr/core/calendar-links";
import { formatDate } from "@ziffr/core/format";

/** The Calendar Links of the Workspace, each with Revoke. */
export function CalendarLinks({ links }: { links: CalendarLinkListed[] }) {
  const [pending, start] = useTransition();
  const revoke = (l: CalendarLinkListed) => start(async () => {
    try { unwrap(await revokeCalendarLink(l.personId)); toast.success(`${l.name}'s calendar link revoked`); } catch (err) { toast.error("Not done", { description: shown(err) }); }
  });
  return (
    <SettingsSection title="Calendar Links" description="Who shows their schedule in a calendar app. Anyone with a link's address sees that person's schedule, so revoke one that may have reached someone else. Its person can make a new one on My schedule.">
      {links.length === 0 ? <p className="text-sm text-muted-foreground">Nobody has one.</p> : (
        <ul className="divide-y divide-border text-sm">
          {links.map((l) => (
            <li key={l.personId} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2 first:pt-0 last:pb-0">
              <span className="font-medium">{l.name}</span>
              <span className="text-muted-foreground">made {formatDate(l.createdAt)}</span>
              <span className="text-muted-foreground">{l.lastFetchedAt ? `last fetched ${formatDate(l.lastFetchedAt)}` : "never fetched"}</span>
              <Button type="button" variant="ghost" size="icon" className="ml-auto text-muted-foreground max-md:size-11" aria-label={`Revoke ${l.name}'s calendar link`} disabled={pending} onClick={() => revoke(l)}><Trash2 aria-hidden /></Button>
            </li>
          ))}
        </ul>
      )}
    </SettingsSection>
  );
}
