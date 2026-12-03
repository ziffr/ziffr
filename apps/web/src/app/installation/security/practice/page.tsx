// Practice Workspace (spec 0063 and 0084 ticket B1; GLOSSARY: Practice Workspace, Installation Admin): the Installation
// Admin's own place to try everything, on a page of its own. Not found for everyone but an Installation Admin.
import { practiceWorkspaceState } from "@ziffr/core/practice-workspace";
import { atAdminAddress, panelPageActor } from "@/lib/installation";
import { panelPath } from "@/lib/panel-routes";
import { SITE_URL } from "@/lib/sign-in";
import { optionalActor } from "@/lib/viewer";
import { PanelShell } from "../../panel-nav";
import { PracticeWorkspaceSection } from "../../practice-workspace";

export default async function Page() {
  const actor = await panelPageActor(panelPath("practice"));
  const practice = await practiceWorkspaceState(actor, (await optionalActor())?.workspaceId ?? null);
  // At the Admin Address no Workspace is open, so the Practice Workspace is opened in Ziffr itself.
  const admin = await atAdminAddress();
  return (
    <PanelShell current="practice" title="Practice Workspace" sub="A Workspace of your own to try everything in. Only Installation Admins see this page.">
      <PracticeWorkspaceSection state={practice} app={admin ? SITE_URL : null} />
    </PanelShell>
  );
}
