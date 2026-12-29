// Administrators (spec 0084 ticket B1; GLOSSARY: Installation Admin): who runs this Installation, on a page of their own.
// Not found for everyone but an Installation Admin; the core checks again in every read and change.
import { installationAdmins } from "@ziffr/core/installation-admins";
import { panelPageActor } from "@/lib/installation";
import { panelPath } from "@/lib/panel-routes";
import { PanelShell } from "../../panel-nav";
import { AdminsSection } from "../../screen";
import { SignOutEverywhere } from "./sign-out-everywhere";

export default async function Page() {
  const actor = await panelPageActor(panelPath("administrators"));
  const admins = await installationAdmins(actor);
  return (
    <PanelShell current="administrators" title="Administrators" sub="The people who run this Ziffr. Only Installation Admins see this page.">
      <AdminsSection admins={admins} />
      <SignOutEverywhere />
    </PanelShell>
  );
}
