// "Workspace moves" (GLOSSARY: Workspace Transfer, Organisation Admin; spec 0114): the Workspaces offered to this Organisation Admin,
// with only what they would see afterwards (name, people and roles, counts), and accept or decline. For Organisation Admins only, and
// only where the screens are on; anyone else gets "not found".
import { notFound } from "next/navigation";
import { Forbidden } from "@ziffr/core/actor";
import { organisationOfWorkspaceId } from "@ziffr/core/organisations";
import { dayWords } from "@ziffr/core/retention-words";
import { incomingWorkspaceTransfers } from "@ziffr/core/workspace-transfer";
import { ListPage } from "@/components/page-templates";
import { Card } from "@/components/ui/card";
import { currentActor } from "@/lib/viewer";
import { AnswerTransfer } from "./buttons";

/** Always read fresh: offers arrive and are withdrawn while the page is open. */
export const dynamic = "force-dynamic";

const ROLE: Record<string, string> = { owner: "Owner", guest: "Guest", member: "Member", admin: "Admin" };

export default async function WorkspaceMovesPage() {
  const actor = await currentActor();
  const organisation = await organisationOfWorkspaceId(actor.workspaceId);
  let offers;
  try {
    offers = await incomingWorkspaceTransfers({ personId: actor.personId, organisationId: organisation.id });
  } catch (e) {
    if (e instanceof Forbidden) notFound();
    throw e;
  }
  return (
    <ListPage title="Workspace moves" sub={<span className="break-words [overflow-wrap:anywhere]">Workspaces offered to {organisation.name}. You see their names, people and counts, never what is in them, and you get no role in them.</span>} keepOnPhone>
      {offers.length === 0 && <p className="text-sm text-muted-foreground">No Workspace is offered to you right now.</p>}
      <ul className="flex flex-col gap-3">
        {offers.map((o) => (
          <li key={o.id}>
            <Card className="gap-3 p-4 text-sm">
              <p className="break-words font-medium">{o.workspaceName}</p>
              <p className="break-words text-muted-foreground">Offered by {o.offeredBy}, until {dayWords(o.expiresAt.slice(0, 10))}. {o.metrics} {o.metrics === 1 ? "Metric" : "Metrics"}, {o.people.length} {o.people.length === 1 ? "person" : "people"}.</p>
              <ul className="flex flex-col gap-1">
                {o.people.map((p, i) => <li key={i} className="break-words">{p.name}{p.email && p.email !== p.name ? ` (${p.email})` : ""}: {ROLE[p.role] ?? p.role}</li>)}
              </ul>
              <AnswerTransfer id={o.id} name={o.workspaceName} organisation={{ id: organisation.id, name: organisation.name }} />
            </Card>
          </li>
        ))}
      </ul>
    </ListPage>
  );
}
