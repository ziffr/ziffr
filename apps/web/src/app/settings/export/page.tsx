// Workspace Export in the workspace settings (spec 0040, ticket 8; GLOSSARY: Workspace Export): the Workspace as one
// file, for its Owner to keep or to run on another Ziffr. Shows what the file will hold and what it leaves out before
// the download; the download itself is /settings/export/download. Owner only, and never the demo.
import { notFound } from "next/navigation";
import { sessionStartedAt } from "@/lib/session-start";
import { PageHeader } from "@/components/page-header";
import { WorkspaceExportButton } from "@/components/workspace-export-button";
import { isDemo } from "@/lib/auth";
import { currentActor } from "@/lib/viewer";
import { Forbidden } from "@ziffr/core/actor";
import { previewWorkspaceExport, workspaceExportState } from "@ziffr/core/workspace-export";
import { organisationExportState } from "@ziffr/core/organisation-export";
import { OrganisationExportButton } from "@/components/organisation-export-button";

const SUB = "Everything you may see in this Workspace as one file: its Metrics and their values, dashboards, decks, Workflows, Themes, Groups and Shares, and its people as invitations.";
const WHAT: [keyof Awaited<ReturnType<typeof previewWorkspaceExport>>["counts"], string, string][] = [
  ["metric", "Metric", "Metrics"], ["dashboard", "dashboard", "dashboards"], ["deck", "deck", "decks"], ["workflow", "Workflow", "Workflows"], ["theme", "Theme", "Themes"],
  ["person", "person to invite", "people to invite"], ["group", "Group", "Groups"], ["share", "Share", "Shares"],
];

export default async function WorkspaceExportPage() {
  if (await isDemo()) return (<><PageHeader title="Workspace Export" keepOnPhone sub={SUB} /><p className="text-sm text-muted-foreground">The demo can&apos;t be exported.</p></>);
  // Someone who is not a member of this Workspace finds nothing here.
  const actor = await currentActor().catch(() => notFound());
  let preview, state, orgState;
  try {
    const started = await sessionStartedAt();
    [preview, state, orgState] = await Promise.all([previewWorkspaceExport(actor), workspaceExportState(actor, { sessionStartedAt: started }), organisationExportState(actor, { sessionStartedAt: started })]);
  } catch (e) {
    if (!(e instanceof Forbidden)) throw e;
    return (<><PageHeader title="Workspace Export" keepOnPhone sub={SUB} /><p className="text-sm text-muted-foreground">Only the Workspace&apos;s Owner downloads a Workspace Export.</p></>);
  }
  return (
    <>
      <PageHeader title="Workspace Export" sub={SUB} />
      <div className="layout-reading space-y-8 text-sm">
        <section className="space-y-2">
          <p>The file is for another Ziffr to read as a new Workspace, or for you to keep. It is made while you download it, and a very large Workspace sends nothing until the file is ready. The file is deleted when the download ends or is cut off; if the server stops in the middle, at its next start. A Workspace over the size limit is refused, and nothing is kept. <strong className="font-medium">It holds every value in the clear: keep it as private as the Workspace.</strong></p>
          <p className="text-muted-foreground">People are in it as invitations that send nothing until the new Owner chooses to. It holds no Access Key, Feed Key, Webhook address or secret and no Connector link: make those again where you run it. It holds what you may see, so a Metric nobody shared with you is not in it.</p>
        </section>
        <section aria-labelledby="holds-h" className="space-y-2">
          <h2 id="holds-h" className="text-base font-semibold">What it will hold</h2>
          <ul className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
            {WHAT.map(([k, one, many]) => <li key={k}>{preview.counts[k].toLocaleString("en")} {preview.counts[k] === 1 ? one : many}</li>)}
          </ul>
          <p className="text-muted-foreground">With every value, Target Series point and Projection of those Metrics.</p>
        </section>
        {preview.leftOut.length > 0 && (
          <section aria-labelledby="left-h" className="space-y-2">
            <h2 id="left-h" className="text-base font-semibold">What stays out</h2>
            <p className="text-muted-foreground">The file keeps to what its format can carry. Nothing is cut short: what does not fit is left out, and said here.</p>
            <ul className="divide-y divide-border rounded-[var(--radius-card)] border border-border">
              {preview.leftOut.map((l, i) => (
                <li key={i} className="px-3 py-2"><span className="font-medium">{l.what}: {l.name}.</span> <span className="text-muted-foreground">{l.why}</span></li>
              ))}
            </ul>
          </section>
        )}
        <section className="space-y-3 border-t border-border pt-6">
          {state.signedInRecently
            ? <p className="text-muted-foreground">You signed in within the last 10 minutes, so you can download it now.</p>
            : <p className="text-muted-foreground">A Workspace Export asks for a sign-in from the last 10 minutes. Sign in again, and you come back here to download it.</p>}
          <WorkspaceExportButton signedInRecently={state.signedInRecently} />
        </section>
        {orgState && (
          <section aria-labelledby="org-h" className="space-y-3 border-t border-border pt-6">
            <h2 id="org-h" className="text-base font-semibold">Organisation Export</h2>
            <p>One file for each of the {orgState.workspaces.toLocaleString("en")} {orgState.workspaces === 1 ? "Workspace" : "Workspaces"} of {orgState.organisationName}, and a list of them, in one download. Each file holds what you may see in that Workspace, so it can be partial, and the list says so. <strong className="font-medium">Like the Workspace Export it is not encrypted: keep it as private as the Workspaces, and delete it after you have used it.</strong></p>
            {orgState.lacking.length > 0
              ? <p className="text-muted-foreground">It needs a person who is an Organisation Admin and an Owner of every Workspace. You are not an Owner of: {orgState.lacking.join(", ")}. Ask an Owner of each to make you one.</p>
              : <>
                  {orgState.signedInRecently
                    ? <p className="text-muted-foreground">You signed in within the last 10 minutes, so you can download it now.</p>
                    : <p className="text-muted-foreground">It asks for a sign-in from the last 10 minutes. Sign in again, and you come back here to download it.</p>}
                  <OrganisationExportButton signedInRecently={orgState.signedInRecently} />
                </>}
          </section>
        )}
      </div>
    </>
  );
}
