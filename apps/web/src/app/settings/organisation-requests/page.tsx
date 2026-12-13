// "Organisation Requests" (GLOSSARY: Organisation Request; spec 0114): what the Organisation's Admins ask of this Workspace, for its Owners
// and Admins to answer. Nothing changes until someone here says yes.
import { notFound } from "next/navigation";
import { organisationOfWorkspaceId } from "@ziffr/core/organisations";
import { organisationAdminScreensOn } from "@ziffr/core/organisation-gate";
import { openOrganisationRequests } from "@ziffr/core/organisation-requests";
import { ListPage } from "@/components/page-templates";
import { Card } from "@/components/ui/card";
import { currentActor } from "@/lib/viewer";
import { addWithoutAskingState, ADD_WITHOUT_ASKING_WARNING } from "@ziffr/core/organisation-auto-approval";
import { removalInbox } from "@ziffr/core/organisation-removal";
import { AnswerButtons, AddWithoutAskingSwitch, RemovalButtons } from "./buttons";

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
  // For a request to remove someone: the numbers and who could take over, read for this Owner only.
  const removals = new Map(await Promise.all(requests.filter((r) => r.kind === "removal" && r.subjectId).map(async (r) => [r.id, await removalInbox(actor, r.subjectId!)] as const)));
  return (
    <ListPage title="Organisation Requests" sub={`The people who look after ${organisation.name} ask you here. Nothing happens until you say yes.`} keepOnPhone>
      {asking?.available && <AddWithoutAskingSwitch on={asking.on} by={asking.by} warning={ADD_WITHOUT_ASKING_WARNING} />}
      {requests.length === 0 && <p className="text-sm text-muted-foreground">Nothing is waiting.</p>}
      <ul className="flex flex-col gap-3">
        {requests.map((r) => {
          const removal = removals.get(r.id);
          if (r.kind === "removal" && removal) {
            const c = removal.counts;
            return (
              <li key={r.id}>
                <Card className="gap-2 p-4 text-sm">
                  <p className="break-words font-medium">{r.requestedBy} asks you to remove {removal.subjectName}</p>
                  <p className="text-muted-foreground">{removal.subjectName} looks after {c.metrics} {c.metrics === 1 ? "Metric" : "Metrics"}, {c.dashboards} {c.dashboards === 1 ? "dashboard" : "dashboards"}, {c.decks} {c.decks === 1 ? "deck" : "decks"} and {c.workflows} {c.workflows === 1 ? "Workflow" : "Workflows"} here, and has {c.openTasks} open {c.openTasks === 1 ? "Task" : "Tasks"}. You choose who takes them over. Nothing changes until you do.</p>
                  <RemovalButtons id={r.id} name={removal.subjectName} successors={removal.successors} defaultSuccessorId={removal.defaultSuccessorId} />
                </Card>
              </li>
            );
          }
          return (
            <li key={r.id}>
              <Card className="gap-2 p-4 text-sm">
                <p className="break-words font-medium">{r.requestedBy} asks to add {r.emails.length === 1 ? "one person" : `${r.emails.length} people`} as {ROLE[r.role ?? ""] ?? "a Member"}</p>
                <ul className="flex flex-col gap-1">{r.emails.map((e) => <li key={e} className="break-all">{e}</li>)}</ul>
                <p className="text-muted-foreground">If you say yes, each person gets the ordinary invitation from you.</p>
                <AnswerButtons id={r.id} />
              </Card>
            </li>
          );
        })}
      </ul>
    </ListPage>
  );
}
