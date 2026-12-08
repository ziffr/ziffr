// What members of a Closed Workspace read (GLOSSARY: Closed Workspace, Installation Admin): that it is closed and whom to
// ask. Only the person's own Workspaces' names and the contact words are read; nothing a Workspace holds.
import { redirect } from "next/navigation";
import { closedWorkspacesOf, closedWords } from "@ziffr/core/workspace-closed";
import { AuthHeading, AuthShell } from "@/components/auth-shell";
import { viewerId } from "@/lib/viewer";

/** Says plainly that the person's Workspace is closed, and whom to ask. */
export default async function ClosedPage() {
  const closed = await closedWorkspacesOf(await viewerId());
  // Nothing closed (any more): the usual way in.
  if (!closed.length) redirect("/");
  return (
    <AuthShell>
      <AuthHeading title={closed.length === 1 ? "This Workspace is closed" : "These Workspaces are closed"} />
      <ul className="space-y-3 text-sm">
        {closed.map((w) => (
          <li key={w.id} className="break-words">
            <span className="font-medium">{w.name}</span>
            <p className="text-muted-foreground">{closedWords(w.contact)}</p>
          </li>
        ))}
      </ul>
      <p className="mt-6 text-sm"><a href="/my-data" className="inline-flex min-h-11 items-center underline">Download my data</a></p>
    </AuthShell>
  );
}
