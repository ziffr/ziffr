// Workspace Export in the workspace settings (spec 0040, ticket 8; GLOSSARY: Workspace Export): the Workspace as one
// file, for its Owner to keep or to run on another Ziffr. Shows what the file will hold and what it leaves out before
// the download; the download itself is /settings/export/download. Owner only, and never the demo.
import { notFound } from "next/navigation";
import { sessionStartedAt } from "@/lib/session-start";
import { PageHeader } from "@/components/page-header";
import { WorkspaceExportFlow } from "@/components/workspace-export-flow";
import { isDemo } from "@/lib/auth";
import { currentActor } from "@/lib/viewer";
import { Forbidden } from "@ziffr/core/actor";
import { previewWorkspaceExport, workspaceExportState } from "@ziffr/core/workspace-export";
import { organisationExportState } from "@ziffr/core/organisation-export";
import { OrganisationExportButton } from "@/components/organisation-export-button";

const SUB = "Everything you may see in this Workspace as one file: its Metrics and their values, dashboards, decks, Workflows, Themes, Groups and Shares, and its people as invitations.";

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
        <WorkspaceExportFlow preview={preview} signedInRecently={state.signedInRecently} />
      </div>
      <div className="mt-8 layout-reading space-y-8 text-sm">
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
