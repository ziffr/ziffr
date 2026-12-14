// The Plan and billing page (GLOSSARY: Plan, Billing Owner, Workspace Limit; specs 0029 and 0081): the Workspace's plan
// and how much of it is used, a running trial's links, who pays, and the Workspaces this person pays for. Owners and
// Admins have it; nobody else, and the demo has none. The core decides again behind every read and button.
// With Ziffr Cloud set up, the Billing Owner's card has a button to its plans, framed on this page (ticket #2302):
// `?view=plans` shows them in place of the card, so the browser's Back button returns to it.
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { currentActor } from "@/lib/viewer";
import { isDemo } from "@/lib/auth";
import { FormPage } from "@/components/page-templates";
import { sizeAndUsage, trialMetricNumbers } from "@ziffr/core/workspace-usage";
import { billingOwnerName, billingScreen, workspacesPaidBy } from "@ziffr/core/billing-owner";
import { trialStatus } from "@ziffr/core/trial-end";
import { cloudUrl, handoverOffered } from "@ziffr/core/cloud-api";
import { upgradeOffer } from "@ziffr/core/upgrade-offer";
import { organisationBoughtPlan, planManagedIn } from "@ziffr/core/plan-status";
import { workspacePlanAtOrganisation } from "@ziffr/core/organisation-plan";
import { PlanCard } from "../workspace/size-usage";
import { BillingSection } from "../workspace/billing";
import { PlanEmbed } from "./plan-embed";

/** `view=plans` asks for the plans; it is answered only for who may use the handover, everyone else gets the card. */
export default async function PlanPage({ searchParams }: { searchParams: Promise<{ view?: string | string[] }> }) {
  const actor = await currentActor();
  if (actor.role === "guest") redirect("/metrics");
  const demo = await isDemo();
  if (demo || (actor.role !== "owner" && actor.role !== "admin")) redirect("/settings/workspace");
  // With billing at the Organisation (spec 0114a) this page only reads: who pays, and for an Organisation Admin the way to the Organisation's Plan page.
  const atOrganisation = await workspacePlanAtOrganisation(actor).catch(() => null);
  const usage = await sizeAndUsage(actor).catch(() => null);
  // Handing billing over is the Owners' (spec 0081); an Admin only reads who pays.
  const billing = actor.role === "owner" && !atOrganisation ? await billingScreen(actor) : null;
  const payer = billing ? null : atOrganisation ? atOrganisation.billingOwnerName : await billingOwnerName(actor).catch(() => null);
  // Null for everyone but the person who may buy: the same answer as the upgrade box in the menu.
  const offer = atOrganisation ? null : await upgradeOffer(actor).catch(() => null);
  const hosted = handoverOffered(actor) && !atOrganisation;
  // Who may use the handover: the Billing Owner, where there is a Ziffr Cloud. The card's buttons and the framed plans alike.
  // A plan bought in another Workspace is managed there: no buttons and no plans here. The core refuses the handover too.
  const managedIn = atOrganisation ? null : await planManagedIn(actor).catch(() => null);
  const cloud = hosted && !managedIn && billing?.billingOwner?.id === actor.personId;
  const service = cloud ? cloudUrl() : null;
  const plans = !!service && (await searchParams).view === "plans";
  const sub = (paid: number) => (paid ? "Your plan, and the Workspaces you pay for." : "What this Workspace is on, how much of it is used, and who pays.");
  const paid = atOrganisation ? [] : await workspacesPaidBy(actor).catch(() => []);
  if (plans) {
    return (
      <FormPage title="Plan and billing" sub={sub(paid.length)} wide>
        <div className="flex min-w-0 flex-col gap-4">
          <Link href="/settings/plan" className="inline-flex min-h-11 items-center gap-1.5 self-start text-sm font-medium underline-offset-2 hover:underline">
            <ArrowLeft aria-hidden className="size-4" />Back to your plan
          </Link>
          <PlanEmbed service={new URL(service).origin} />
        </div>
      </FormPage>
    );
  }
  const plan = await organisationBoughtPlan(actor).catch(() => null);
  const status = await trialStatus(actor.workspaceId);
  const numbers = status && !status.ended ? await trialMetricNumbers(actor) : null;
  const trial = status && numbers ? { endsAt: status.endsAt, daysLeft: status.daysLeft, keeps: status.keeps, metrics: numbers.inTrial, afterwards: hosted && status.keeps ? numbers.afterwards : null } : null;
  return (
    <FormPage title="Plan and billing" sub={sub(paid.length)}>
      <PlanCard usage={usage} plan={plan} trial={trial} owner={actor.role === "owner"} offer={offer} cloud={cloud} managedIn={managedIn} framed={!!service} paid={paid}>
        {billing
          ? <BillingSection me={actor.personId} billingOwner={billing.billingOwner} pending={billing.pending} owners={billing.owners} />
          : <>
              <p className="text-sm">{payer ? <>Billing Owner: <span className="font-medium">{payer}</span>.</> : "This Workspace has no Billing Owner."}</p>
              {atOrganisation?.organisationAdmin && <Link href="/organisation/plan" className="inline-flex min-h-11 items-center text-sm font-medium underline underline-offset-2">Change the plan in the Organisation</Link>}
            </>}
      </PlanCard>
    </FormPage>
  );
}
