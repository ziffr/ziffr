// Trials and limits (spec 0084 ticket B1; GLOSSARY: Installation Settings, Installation Admin): the sections of the old Settings page
// that belong together, on a page of their own. Not found for everyone but an Installation Admin; the core checks again.
import { panelPageActor } from "@/lib/installation";
import { panelPath } from "@/lib/panel-routes";
import { PanelShell } from "../panel-nav";
import { SettingsBody } from "../settings-body";

export default async function Page() {
  const actor = await panelPageActor(panelPath("trials"));
  return (
    <PanelShell current="trials" title="Trials and limits" sub="How long trials last, what they may hold, and the most Metrics a Workspace may have. Only Installation Admins see this page.">
      <SettingsBody actor={actor} ids={["trial_limits", "trials", "limits"]} />
    </PanelShell>
  );
}
