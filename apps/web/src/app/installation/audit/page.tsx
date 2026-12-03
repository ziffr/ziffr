// Audit (spec 0084 ticket B1; GLOSSARY: Installation Admin): what was changed on this Installation and by whom, by the
// setting's name and never its value. Not found for everyone but an Installation Admin; the core checks again.
import { installationEvents } from "@ziffr/core/installation-admins";
import { panelPageActor } from "@/lib/installation";
import { panelPath } from "@/lib/panel-routes";
import { PanelShell } from "../panel-nav";
import { ChangesSection } from "../screen";

export default async function Page() {
  const actor = await panelPageActor(panelPath("audit"));
  const events = await installationEvents(actor, 50);
  return (
    <PanelShell current="audit" title="Audit" sub="Who changed what on this Installation. Only Installation Admins see this page.">
      <ChangesSection events={events} />
    </PanelShell>
  );
}
