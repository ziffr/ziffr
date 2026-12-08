// The Plan and billing page (GLOSSARY: Plan, Billing Owner, Workspace Limit; specs 0029 and 0081): the Workspace's plan
// and how much of it is used, a running trial's links, who pays, and the Workspaces this person pays for. Owners and
// Admins have it; nobody else, and the demo has none. The core decides again behind every read and button.
// With Ziffr Cloud set up, the Billing Owner also sees its plans here, framed (ticket #2302).
import { redirect } from "next/navigation";
import { currentActor } from "@/lib/viewer";
import { isDemo } from "@/lib/auth";
import { FormPage } from "@/components/page-templates";
import { sizeAndUsage, trialMetricNumbers } from "@ziffr/core/workspace-usage";
import { billingOwnerName, billingScreen, workspacesPaidBy } from "@ziffr/core/billing-owner";
import { trialStatus } from "@ziffr/core/trial-end";
import { cloudUrl, handoverOffered } from "@ziffr/core/cloud-api";
import { upgradeOffer } from "@ziffr/core/upgrade-offer";
import { PlanCard } from "../workspace/size-usage";
import { BillingSection } from "../workspace/billing";
import { PlanEmbed } from "./plan-embed";

export default async function PlanPage() {
  const actor = await currentActor();
  if (actor.role === "guest") redirect("/metrics");
  const demo = await isDemo();
  if (demo || (actor.role !== "owner" && actor.role !== "admin")) redirect("/settings/workspace");
  const usage = await sizeAndUsage(actor).catch(() => null);
  // Handing billing over is the Owners' (spec 0081); an Admin only reads who pays.
  const billing = actor.role === "owner" ? await billingScreen(actor) : null;
  const payer = billing ? null : await billingOwnerName(actor).catch(() => null);
  // Null for everyone but the person who may buy: the same answer as the upgrade box in the menu.
  const offer = await upgradeOffer(actor).catch(() => null);
  const hosted = handoverOffered(actor);
  // Who may use the handover: the Billing Owner, where there is a Ziffr Cloud. The card's buttons and the framed plans alike.
  const cloud = hosted && billing?.billingOwner?.id === actor.personId;
  const service = cloud ? cloudUrl() : null;
  const status = await trialStatus(actor.workspaceId);
  const numbers = status && !status.ended ? await trialMetricNumbers(actor) : null;
  const trial = status && numbers ? { endsAt: status.endsAt, daysLeft: status.daysLeft, keeps: status.keeps, metrics: numbers.inTrial, afterwards: hosted && status.keeps ? numbers.afterwards : null } : null;
  const paid = await workspacesPaidBy(actor).catch(() => []);
  return (
    <FormPage title="Plan and billing" sub={paid.length ? "Your plan, and the Workspaces you pay for." : "What this Workspace is on, how much of it is used, and who pays."} wide={!!service}>
      <PlanCard usage={usage} trial={trial} owner={actor.role === "owner"} offer={offer} cloud={cloud} framed={!!service} paid={paid}>
        {billing
          ? <BillingSection me={actor.personId} billingOwner={billing.billingOwner} pending={billing.pending} owners={billing.owners} />
          : <p className="text-sm">{payer ? <>Billing Owner: <span className="font-medium">{payer}</span>.</> : "This Workspace has no Billing Owner."}</p>}
      </PlanCard>
      {service && (
        <section aria-labelledby="plans-heading" className="flex min-w-0 flex-col gap-3">
          <h2 id="plans-heading" className="text-base leading-snug font-semibold">Plans</h2>
          <PlanEmbed service={new URL(service).origin} />
        </section>
      )}
    </FormPage>
  );
}
