// "Organisation Requests" (GLOSSARY: Organisation Request; spec 0114): what the Organisation's Admins ask of this Workspace, for its Owners
// and Admins to answer. Add requests now; removal requests share this page later. Nothing changes until someone here says yes.
import { notFound } from "next/navigation";
import { organisationOfWorkspaceId } from "@ziffr/core/organisations";
import { organisationAdminScreensOn } from "@ziffr/core/organisation-gate";
import { openOrganisationRequests } from "@ziffr/core/organisation-requests";
import { ListPage } from "@/components/page-templates";
import { Card } from "@/components/ui/card";
import { currentActor } from "@/lib/viewer";
import { addWithoutAskingState, ADD_WITHOUT_ASKING_WARNING } from "@ziffr/core/organisation-auto-approval";
import { AnswerButtons, AddWithoutAskingSwitch } from "./buttons";

/** Always read fresh: requests arrive and are answered. */
export const dynamic = "force-dynamic";

const ROLE: Record<string, string> = { guest: "Guest", member: "Member", admin: "Admin" };

export default async function OrganisationRequestsInbox() {
  const actor = await currentActor();
  if (actor.role !== "owner" && actor.role !== "admin") notFound();
  const organisation = await organisationOfWorkspaceId(actor.workspaceId);
  if (!(await organisationAdminScreensOn(organisation.id))) notFound();
  const requests = await openOrganisationRequests(actor);
  const asking = actor.role === "owner" ? await addWithoutAskingState(actor) : null;
  return (
    <ListPage title="Organisation Requests" sub={`The people who look after ${organisation.name} ask you here. Nothing happens until you say yes.`} keepOnPhone>
      {asking?.available && <AddWithoutAskingSwitch on={asking.on} by={asking.by} warning={ADD_WITHOUT_ASKING_WARNING} />}
      {requests.length === 0 && <p className="text-sm text-muted-foreground">Nothing is waiting.</p>}
      <ul className="flex flex-col gap-3">
        {requests.map((r) => (
          <li key={r.id}>
            <Card className="gap-2 p-4 text-sm">
              <p className="break-words font-medium">{r.requestedBy} asks to add {r.emails.length === 1 ? "one person" : `${r.emails.length} people`} as {ROLE[r.role ?? ""] ?? "a Member"}</p>
              <ul className="flex flex-col gap-1">{r.emails.map((e) => <li key={e} className="break-all">{e}</li>)}</ul>
              <p className="text-muted-foreground">If you say yes, each person gets the ordinary invitation from you.</p>
              <AnswerButtons id={r.id} />
            </Card>
          </li>
        ))}
      </ul>
    </ListPage>
  );
}
