// "Billing" of the Organisation (GLOSSARY: Billing Owner, Organisation, Organisation Admin; spec 0114a, A4): who pays, and the
// hand-over by consent. For the Organisation's Admins and its Billing Owner only; anyone else, and every Organisation that cannot
// hold a Plan, gets the same "not found". The names shown are ones the Admin already sees on the people page.
import { notFound } from "next/navigation";
import { Forbidden } from "@ziffr/core/actor";
import { organisationOfWorkspaceId } from "@ziffr/core/organisations";
import { organisationAdminScreensOn } from "@ziffr/core/organisation-gate";
import { organisationBillingState } from "@ziffr/core/organisation-billing";
import { listOrganisationPeople } from "@ziffr/core/organisation-people";
import { ListPage } from "@/components/page-templates";
import { Card } from "@/components/ui/card";
import { currentActor } from "@/lib/viewer";
import { ChangeBillingOwner, WithdrawOfferButton } from "./buttons";

/** Always read fresh: an answer to an offer changes who holds billing. */
export const dynamic = "force-dynamic";

export default async function OrganisationBillingPage({ searchParams }: { searchParams: Promise<{ q?: string; change?: string }> }) {
  const query = await searchParams;
  const actor = await currentActor();
  const organisation = await organisationOfWorkspaceId(actor.workspaceId);
  if (!(await organisationAdminScreensOn(organisation.id))) notFound();
  const person = { personId: actor.personId };
  let state;
  try {
    state = await organisationBillingState(person, organisation.id);
  } catch (e) {
    if (e instanceof Forbidden) notFound();
    throw e;
  }
  const search = typeof query.q === "string" ? query.q.slice(0, 100) : "";
  // The people to offer to: the same list the Admin already sees, minus the holder, the asker and the blocked; the core checks again on offer.
  let candidates: { id: string; name: string }[] = [];
  if (state.mayOffer) {
    try {
      const list = await listOrganisationPeople({ ...person, organisationId: organisation.id }, { search, page: 1 });
      candidates = list.people.filter((p) => !p.blocked && p.personId !== state.billingOwner?.id && p.personId !== actor.personId && p.workspaces.some((w) => w.role !== "guest")).map((p) => ({ id: p.personId, name: p.name }));
    } catch (e) {
      if (!(e instanceof Forbidden)) throw e;
    }
  }
  const alone = !state.pending && candidates.length === 0 && !search;
  return (
    <ListPage title="Billing" sub={`Who pays for ${organisation.name}. Billing moves only when the other person says yes.`} keepOnPhone>
      <Card className="gap-3 p-4">
        <h2 className="text-base font-semibold">Billing Owner</h2>
        <p className="break-words">{state.isBillingOwner ? "You" : (state.billingOwner?.name ?? "Nobody yet")}{state.isDefault && state.billingOwner ? <span className="ml-2 text-sm text-muted-foreground">until someone else is named</span> : null}</p>
        {state.pending && (
          <p className="text-sm text-muted-foreground break-words">Waiting for {state.pending.name} to say yes.</p>
        )}
        {state.mayOffer && state.pending && <WithdrawOfferButton />}
        {state.mayOffer && !alone && <ChangeBillingOwner candidates={candidates} search={search} defaultOpen={query.change === "1"} />}
        {state.mayOffer && alone && <p className="text-sm text-muted-foreground">You can hand billing to someone once a second person works in your Workspaces.</p>}
        {!state.mayOffer && <p className="text-sm text-muted-foreground">Only the Billing Owner hands billing over.</p>}
      </Card>
    </ListPage>
  );
}
