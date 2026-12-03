// Announcements (spec 0054 and 0084 ticket B1; GLOSSARY: Announcement, Installation Admin): the lines shown above every
// screen of this Installation, on a page of their own. Not found for everyone but an Installation Admin.
import { installationAnnouncements } from "@ziffr/core/installation-announcements";
import { panelPageActor } from "@/lib/installation";
import { panelPath } from "@/lib/panel-routes";
import { PanelShell } from "../panel-nav";
import { InstallationAnnouncements } from "../screen";

export default async function Page() {
  const actor = await panelPageActor(panelPath("announcements"));
  const rows = await installationAnnouncements(actor);
  return (
    <PanelShell current="announcements" title="Announcements" sub="One plain line above every screen, for a maintenance window or anything else everyone should read. Only Installation Admins see this page.">
      <InstallationAnnouncements rows={rows} />
    </PanelShell>
  );
}
