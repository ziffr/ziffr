// "Ask to add people" (GLOSSARY: Organisation Request, Organisation Admin; spec 0114): an Organisation Admin asks for people to be added
// to a Workspace and sees where each request stands: waiting, approved or declined, and the Workspace's name, never an address
// or what the approver did. For Organisation Admins only, and only where the screens are on; anyone else gets "not found".
import { notFound } from "next/navigation";
import { Forbidden } from "@ziffr/core/actor";
import { organisationOfWorkspaceId } from "@ziffr/core/organisations";
import { listOwnOrganisationRequests, organisationWorkspaces } from "@ziffr/core/organisation-requests";
import { ListPage } from "@/components/page-templates";
import { Card } from "@/components/ui/card";
import { currentActor } from "@/lib/viewer";
import { AddPeopleForm, WithdrawButton } from "./forms";

/** Always read fresh: answers arrive while the page is open. */
export const dynamic = "force-dynamic";

const ROLE: Record<string, string> = { guest: "Guest", member: "Member", admin: "Admin" };
const STATE: Record<string, string> = { waiting: "Waiting for the Owners", approved: "Approved", declined: "Declined", withdrawn: "Withdrawn" };
const REMOVAL_STATE: Record<string, string> = { waiting: "Waiting for the Owners", approved: "Removed", declined: "Not now", withdrawn: "Withdrawn" };

export default async function OrganisationRequestsPage() {
  const actor = await currentActor();
  const organisation = await organisationOfWorkspaceId(actor.workspaceId);
  const who = { personId: actor.personId, organisationId: organisation.id };
  let own, workspaces;
  try {
    [own, workspaces] = await Promise.all([listOwnOrganisationRequests(who), organisationWorkspaces(who)]);
  } catch (e) {
    if (e instanceof Forbidden) notFound();
    throw e;
  }
  return (
    <ListPage title="Ask to add people" sub={`You cannot read what is in ${organisation.name}'s Workspaces, so adding someone is always the Workspace's Owners' decision. You ask here; they say yes or no.`} keepOnPhone>
      <Card className="gap-3 p-4">
        <AddPeopleForm workspaces={workspaces} />
      </Card>
      <p className="text-sm text-muted-foreground">{own.waiting} waiting, {own.approved} approved, {own.declined} declined.</p>
      <ul className="flex flex-col gap-3">
        {own.requests.map((r) => (
          <li key={r.id}>
            <Card className="gap-2 p-4 text-sm">
              <p className="break-words font-medium">{r.kind === "removal" ? `Remove ${r.subjectName ?? "someone"} from ${r.workspaceName}` : `${r.addresses} ${r.addresses === 1 ? "person" : "people"} to ${r.workspaceName}${r.role ? ` as ${ROLE[r.role] ?? r.role}` : ""}`}</p>
              <p className="text-muted-foreground">{(r.kind === "removal" ? REMOVAL_STATE : STATE)[r.state] ?? r.state}{r.kind === "removal" && r.removeNow ? " (removed now)" : ""}</p>
              {r.state === "waiting" && <WithdrawButton id={r.id} />}
            </Card>
          </li>
        ))}
      </ul>
    </ListPage>
  );
}
