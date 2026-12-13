// The line every page shows to people in a Workspace that is going to be deleted with its only Owner's account (issue #2946;
// GLOSSARY: Deleted person): the day, and the way to download what they own. Counts and names only of their own Workspaces.
import Link from "next/link";
import { closingWorkspacesOf } from "@ziffr/core/account-and-workspaces-deletion";

/** The notice: one sentence per closing Workspace and the link to the download page. */
export function ClosingWorkspacesBar({ workspaces }: { workspaces: { name: string; runAt: string }[] }) {
  return (
    <p role="status" className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-3 gap-y-1 px-4 pt-3 text-xs text-[var(--foreground)] sm:px-6">
      <span>{workspaces.map((w) => `${w.name} will be deleted on ${new Date(w.runAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}`).join(". ")}. It takes no new content.</span>
      <Link href="/my-data/owned" className="inline-flex min-h-11 items-center underline">Download what you own</Link>
    </p>
  );
}

/** Finds this Workspace's notice for the person (nothing in the demo or for a key); a failed read shows nothing, never a wrong day. */
export async function ClosingWorkspacesNotice({ personId, keyed, demo, workspaceId }: { personId: string; keyed: boolean; demo: boolean; workspaceId: string }) {
  const all = demo || keyed ? [] : await closingWorkspacesOf(personId).catch(() => []);
  const here = all.filter((w) => w.workspaceId === workspaceId);
  return here.length ? <ClosingWorkspacesBar workspaces={here} /> : null;
}
