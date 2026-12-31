// The Installation's audit lines about one person or Workspace (spec 0084 ticket B6; GLOSSARY: Installation Admin): when,
// by whom, and what, in words. A line carries no email address and no content.
import { RelativeTime } from "@/components/relative-time";

/** What each kind of line says; an unknown kind is shown as its own code, never hidden. */
const WORDS: Record<string, string> = {
  "organisation.admin_named": "Named another Organisation Admin", "user.blocked": "Blocked", "user.unblocked": "Unblocked", "user.signed_out": "Signed out everywhere", "user.items_ended": "Ended what they made", "user.run_secrets_reset": "Reset the run secrets of Feeds they could have seen", "person.data_downloaded": "Downloaded their own data",
  "session.expired": "Admin session ended (time limit)", "session.signed_out": "Signed out", "session.signed_out_everywhere": "Signed out everywhere",
  "user.deleted": "Account deleted", "user.delete_failed": "Account deletion failed",
  "workspace.trial_extended": "Trial extended", "workspace.trial_ended": "Trial ended", "workspace_limit.set": "Limit changed", "workspace_limit.removed": "Own limit removed", "raw_allowance.set": "Raw Records allowance changed", "raw_allowance.removed": "Raw Records allowance set back to the default", "workspace.closed": "Closed", "workspace.reopened": "Reopened",
};

/** The lines, newest first, or a sentence that there are none. */
export function AuditLines({ lines }: { lines: { at: string; actorName: string; kind: string }[] }) {
  if (!lines.length) return <p className="text-muted-foreground">Nothing recorded yet.</p>;
  return (
    <ul className="divide-y divide-border">
      {lines.map((l, i) => (
        <li key={i} className="flex flex-wrap items-baseline justify-between gap-x-3 py-1.5">
          <span>{WORDS[l.kind] ?? l.kind} <span className="text-muted-foreground">by {l.actorName}</span></span>
          <span className="text-xs text-muted-foreground"><RelativeTime at={l.at} /></span>
        </li>
      ))}
    </ul>
  );
}
