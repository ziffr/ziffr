// Deletions (spec 0084 ticket B16; GLOSSARY: Workspace Deletion Request, Deleted person, Installation Admin): the requests that
// wait seven days, for people's accounts and for Workspaces, with the day, who asked and a Cancel. Not found for everyone but
// an Installation Admin; the core checks again. Names and days only: no email text, no code, no content.
import { waitingDeletions } from "@ziffr/core/installation-deletions";
import { panelPageActor } from "@/lib/installation";
import { panelPath } from "@/lib/panel-routes";
import { PanelShell } from "../panel-nav";
import { DeletionList } from "./list";

export default async function Page() {
  const actor = await panelPageActor(panelPath("deletions"));
  const rows = await waitingDeletions(actor);
  return (
    <PanelShell current="deletions" title="Deletions" sub="Accounts and Workspaces that wait to be deleted. Each waits seven days; only an Owner of a Workspace can delete it sooner. Only Installation Admins see this page.">
      <DeletionList rows={rows} />
    </PanelShell>
  );
}
