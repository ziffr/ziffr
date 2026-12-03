// Encryption and keys (spec 0084 ticket B1; GLOSSARY: Workspace Key, Installation Admin): how far the encryption of
// Workspaces is, on a page of its own. Counts and version numbers only; not found for everyone but an Installation Admin.
import { keyProgress } from "@ziffr/core/workspace-key-progress";
import { panelPageActor } from "@/lib/installation";
import { panelPath } from "@/lib/panel-routes";
import { PanelShell } from "../../panel-nav";
import { EncryptionSection } from "../../encryption";

export default async function Page() {
  const actor = await panelPageActor(panelPath("keys"));
  const progress = await keyProgress(actor);
  return (
    <PanelShell current="keys" title="Encryption and keys" sub="How far the encryption of Workspaces is. Only Installation Admins see this page.">
      <EncryptionSection progress={progress} />
    </PanelShell>
  );
}
