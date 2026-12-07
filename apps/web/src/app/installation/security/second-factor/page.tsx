// Second factor (spec 0084 ticket B3; GLOSSARY: Second Factor, Installation Admin): enrol an authenticator app, or give its
// code. Where a second factor is required this is the only page of the panel an admin without a verified code can open.
// It is drawn for an Installation Admin, or for whoever is about to claim an Installation nobody runs yet.
import { secondFactorStatus } from "@ziffr/core/admin-second-factor";
import { authClient } from "@/lib/auth";
import { secondFactorPageActor } from "@/lib/installation";
import { PageHeader } from "@/components/page-header";
import { PanelShell } from "../../panel-nav";
import { SecondFactorForm } from "./form";
import { SignOutEverywhere } from "./sign-out-everywhere";

export default async function Page() {
  const actor = await secondFactorPageActor();
  const status = await secondFactorStatus(actor);
  // The id of the person's verified authenticator app, for the code box; the service accepts a code only for their own.
  const { data } = await (await authClient()).auth.mfa.listFactors();
  const factorId = data?.totp.find((f) => f.status === "verified")?.id ?? null;
  const body = <SecondFactorForm state={status.state} setting={status.setting} factorId={factorId} lockedUntil={status.lockedUntil} lastVerifiedAt={status.lastVerifiedAt} needsSignIn={status.needsSignIn} />;
  // Without a verified code nothing but this page is shown: no navigation to the rest of the panel.
  if (status.state !== "ok") return (<><PageHeader title="Second factor" keepOnPhone sub="Installation Admins sign in with a code from an authenticator app as well." />{body}<SignOutEverywhere /></>);
  return <PanelShell current="second-factor" title="Second factor" keepOnPhone sub="A code from an authenticator app, asked for before any page of this panel opens.">{body}<SignOutEverywhere /></PanelShell>;
}
