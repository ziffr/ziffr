// The Plan of the Organisation (GLOSSARY: Organisation, Plan, Billing Owner, Allowance, Metric Pool; spec 0114a, ticket A5): its name,
// its Plan, what the Plan holds and how many Metrics all its Workspaces use together, and the buttons that hand over to Ziffr Cloud.
// It shows no Workspace content and names no Workspace: the Organisation is a roster and a rule-setter, never a reader. Organisation
// Admins see it all; the Billing Owner who is no Admin sees the Plan's name and the way to billing and invoices. Anyone else, and an
// Installation where billing is not at the Organisation, gets the same "not found". The core decides again behind every button.
import { notFound } from "next/navigation";
import { Forbidden } from "@ziffr/core/actor";
import { organisationOfWorkspaceId } from "@ziffr/core/organisations";
import { organisationAdminScreensOn } from "@ziffr/core/organisation-gate";
import { organisationPlanView } from "@ziffr/core/organisation-plan";
import { dayWords } from "@ziffr/core/workspace-usage";
import { FormPage } from "@/components/page-templates";
import { Card } from "@/components/ui/card";
import { currentActor } from "@/lib/viewer";
import { Handover, comingWords, holdsWords } from "../../settings/workspace/size-usage";

/** Always read fresh: a plan change or a new Billing Owner shows at once. */
export const dynamic = "force-dynamic";

const ACTION = "/organisation/plan/handover";
const LABEL = "text-sm text-muted-foreground";

export default async function OrganisationPlanPage() {
  const actor = await currentActor();
  const organisation = await organisationOfWorkspaceId(actor.workspaceId);
  if (!(await organisationAdminScreensOn(organisation.id))) notFound();
  let view;
  try {
    view = await organisationPlanView({ personId: actor.personId, key: actor.key }, organisation.id);
  } catch (e) {
    if (e instanceof Forbidden) notFound();
    throw e;
  }
  const { plan, allowances, pool } = view;
  const name = plan?.name ?? "Free";
  const holds = plan ? holdsWords(plan) : null;
  const coming = plan?.scheduled;
  return (
    <FormPage title="Plan" sub={`The plan of ${view.organisation.name}.`}>
      <Card className="flex min-w-0 flex-col gap-4 p-4 sm:p-6">
        <div className="min-w-0">
          <p className={LABEL}>Plan</p>
          <p className="break-words text-lg font-semibold">{name}</p>
          {coming && <p className={`mt-1 ${LABEL}`}>{comingWords(coming, name)}</p>}
          {plan?.paymentProblem && <p role="status" className="mt-1 text-sm">The last payment did not go through. Update the card before {dayWords(plan.paymentProblem.endsOn)} to keep the plan.</p>}
          {holds && view.isAdmin && <p className={`mt-1 ${LABEL}`}>{holds}</p>}
        </div>
        <p className="break-words text-sm">Billing Owner: <span className="font-medium">{view.billingOwner ? (view.isBillingOwner ? "You" : view.billingOwner.name) : "Nobody yet"}</span>.</p>
        {allowances && (
          <ul className="flex flex-col gap-1 text-sm" aria-label="Allowances">
            <li>Workspaces: {allowances.workspaces ?? "no limit"}</li>
            <li>People: {allowances.people ?? "no limit"}</li>
            <li>Guests: {allowances.guests ?? "no limit"}</li>
            {pool && <li>Metrics across all Workspaces: {pool.used} of {pool.metrics}</li>}
          </ul>
        )}
        {!view.hosted && <p className={LABEL}>Plans are handled in Ziffr Cloud, which this Installation is not connected to.</p>}
        <div className="flex min-w-0 flex-col gap-2 sm:max-w-xs">
          {view.mayChangePlan && <Handover to="size" primary action={ACTION}>Change plan</Handover>}
          {view.mayOpenBilling && <Handover to="billing" action={ACTION}>Billing and invoices</Handover>}
          {view.mayCancel && <Handover to="cancel" quiet action={ACTION}>Cancel plan</Handover>}
        </div>
        {!view.isAdmin && <p className={LABEL}>Only an Organisation Admin changes or cancels the plan.</p>}
      </Card>
    </FormPage>
  );
}
