// The Plan page (GLOSSARY: Plan, Billing Owner, Workspace Limit; specs 0029 and 0081): the Workspace's plan and how much of
// it is used, a running trial's links, and who pays. Owners and Admins see the plan and usage, Owners also the billing;
// nobody else has the page, and the demo has none. The core decides again behind every read and button.
import { redirect } from "next/navigation";
import { currentActor } from "@/lib/viewer";
import { isDemo } from "@/lib/auth";
import { FormPage } from "@/components/page-templates";
import { sizeAndUsage } from "@ziffr/core/workspace-usage";
import { billingScreen } from "@ziffr/core/billing-owner";
import { trialStatus } from "@ziffr/core/trial-end";
import { handoverOffered } from "@ziffr/core/cloud-api";
import { SizeAndUsage } from "../workspace/size-usage";
import { TrialLinks } from "../workspace/trial-links";
import { BillingSection } from "../workspace/billing";

export default async function PlanPage() {
  const actor = await currentActor();
  if (actor.role === "guest") redirect("/metrics");
  const demo = await isDemo();
  if (demo || (actor.role !== "owner" && actor.role !== "admin")) redirect("/settings/workspace");
  const usage = await sizeAndUsage(actor).catch(() => null);
  // Billing is the Owners' (spec 0081): who pays, an open offer, the Owners who could take it.
  const billing = actor.role === "owner" ? await billingScreen(actor) : null;
  // The running trial's own links, for its Owner (the downloads check that again): the line above the page is not there
  // for the person who has the upgrade box.
  const trial = actor.role === "owner" ? await trialStatus(actor.workspaceId) : null;
  return (
    <FormPage title="Plan" sub="What this Workspace is on, how much of it is used, and who pays.">
      {usage && <SizeAndUsage usage={usage} cloud={handoverOffered(actor) && billing?.billingOwner?.id === actor.personId} />}
      {trial && !trial.ended && <TrialLinks endsAt={trial.endsAt} keeps={trial.keeps} />}
      {billing && <BillingSection me={actor.personId} billingOwner={billing.billingOwner} pending={billing.pending} owners={billing.owners} />}
    </FormPage>
  );
}
