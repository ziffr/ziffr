// Usage (spec 0084 ticket B1; GLOSSARY: Installation Settings, Installation Admin): the sections of the old Settings page
// that belong together, on a page of their own. Not found for everyone but an Installation Admin; the core checks again.
import { panelPageActor } from "@/lib/installation";
import { panelPath } from "@/lib/panel-routes";
import { PanelShell } from "../panel-nav";
import { SettingsBody } from "../settings-body";
import { TipsResultsSection } from "../tips-results";
import { tipsResults } from "@ziffr/core/tips-results";

export default async function Page() {
  const actor = await panelPageActor(panelPath("usage"));
  const results = await tipsResults(actor);
  return (
    <PanelShell current="usage" title="Usage" sub="What this Installation is used for, as daily counts and never anything a Workspace holds. Only Installation Admins see this page.">
      <SettingsBody actor={actor} ids={["usage"]} />
      <TipsResultsSection results={results} />
    </PanelShell>
  );
}
