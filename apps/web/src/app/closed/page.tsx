// What members of a Closed Workspace read (GLOSSARY: Closed Workspace, Installation Admin): that it is closed and whom to
// ask. Only the person's own Workspaces' names and the contact words are read; nothing a Workspace holds. Owners and
// Admins also get the download buttons; /closed/download checks them again.
import { redirect } from "next/navigation";
import { closedWorkspacesOf, closedWords } from "@ziffr/core/workspace-closed";
import { AuthHeading, AuthShell } from "@/components/auth-shell";
import { workspaceExportState } from "@ziffr/core/workspace-export";
import { closedWorkspaceActor } from "@ziffr/core/workspace-closed-download";
import { signInAgainForClosed } from "@/app/auth-actions";
import { Button } from "@/components/ui/button";
import { sessionStartedAt } from "@/lib/session-start";
import { viewerId } from "@/lib/viewer";

/** Says plainly that the person's Workspace is closed, and whom to ask. */
export default async function ClosedPage() {
  const personId = await viewerId();
  const closed = await closedWorkspacesOf(personId);
  // Nothing closed (any more): the usual way in.
  if (!closed.length) redirect("/");
  const started = await sessionStartedAt();
  // An Owner's Workspace Export needs a recent sign-in; a block or a refusal shows no download at all.
  const rows = await Promise.all(closed.map(async (w) => ({
    ...w,
    recent: w.role === "owner" ? await closedWorkspaceActor(personId, w.id).then((a) => workspaceExportState(a, { sessionStartedAt: started })).then((s) => s.signedInRecently, () => null) : null,
  })));
  return (
    <AuthShell>
      <AuthHeading title={closed.length === 1 ? "This Workspace is closed" : "These Workspaces are closed"} />
      <ul className="space-y-3 text-sm">
        {rows.map((w) => (
          <li key={w.id} className="break-words">
            <span className="font-medium">{w.name}</span>
            <p className="text-muted-foreground">{closedWords(w.contact)}</p>
            {(w.role === "owner" || w.role === "admin") && (
              <div className="mt-2 flex flex-wrap gap-2">
                {w.recent === true && <Download workspaceId={w.id} kind="export" label="Download the Workspace Export" />}
                {w.recent === false && <form action={signInAgainForClosed}><Button type="submit" className="h-auto min-h-11 whitespace-normal">Sign in again to download the Workspace Export</Button></form>}
                <Download workspaceId={w.id} kind="values" label="Download the values (CSV)" />
              </div>
            )}
          </li>
        ))}
      </ul>
      <p className="mt-6 text-sm"><a href="/my-data" className="inline-flex min-h-11 items-center underline">Download my data</a></p>
    </AuthShell>
  );
}

/** One download button: a POST, never a link, so another page cannot start it. */
function Download({ workspaceId, kind, label }: { workspaceId: string; kind: "export" | "values"; label: string }) {
  return (
    <form method="post" action="/closed/download">
      <input type="hidden" name="workspace" value={workspaceId} />
      <input type="hidden" name="kind" value={kind} />
      <Button type="submit" variant={kind === "export" ? "default" : "outline"} className="h-auto min-h-11 whitespace-normal">{label}</Button>
    </form>
  );
}
