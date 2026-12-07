// "Activating your plan" (spec 0003 of Ziffr Cloud, section 6; GLOSSARY: plan, Feature Access, Organisation): the page the
// payment provider's success address opens after someone paid or started a trial. It grants nothing and trusts nothing in its
// address: `session` is ignored and `trial` only chooses the words. It reads the plan Ziffr Cloud pushed for the
// signed-in person's Organisation (a read any member may make) and asks again until it arrives or a minute has passed.
import { Forbidden } from "@ziffr/core/actor";
import { activatingWords, type PlanStatus } from "@ziffr/core/activating-words";
import { organisationPlanStatus } from "@ziffr/core/plan-status";
import { FormPage } from "@/components/page-templates";
import { currentActor } from "@/lib/viewer";
import { ActivatingPoller } from "./poller";

/** Always read fresh: the answer changes when Ziffr Cloud pushes. */
export const dynamic = "force-dynamic";

export default async function ActivatingPage({ searchParams }: { searchParams: Promise<{ trial?: string; session?: string }> }) {
  const query = await searchParams;
  const trial = query.trial === "1"; // A hint for the words only; never access.
  const actor = await currentActor();
  let status: PlanStatus;
  try {
    status = await organisationPlanStatus(actor);
  } catch (e) {
    if (e instanceof Forbidden) return <FormPage title="Activating your plan"><p className="text-sm">Only members of this Organisation can see this. Ask an Owner.</p></FormPage>;
    throw e;
  }
  const waiting = activatingWords({ status, trial, gaveUp: false });
  const gaveUp = activatingWords({ status, trial, gaveUp: true });
  return (
    <FormPage title={waiting.headline}>
      <ActivatingPoller done={status.active} waiting={waiting} gaveUp={gaveUp} />
    </FormPage>
  );
}
