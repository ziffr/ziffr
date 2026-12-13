// Delete a User's account, with or without the Workspaces only they own (issue #2946; GLOSSARY: Deleted person, Installation
// Admin). The facts are counts only: the Installation Admin never sees a Metric's name, a value or a note. The core asks again.
import Link from "next/link";
import { notFound } from "next/navigation";
import { Forbidden, Refused } from "@ziffr/core/actor";
import { accountDeletionFacts } from "@ziffr/core/installation-account-deletion-request";
import { panelPageActor } from "@/lib/installation";
import { PanelShell } from "../../../panel-nav";
import { DeleteWithWorkspaces } from "./form";

export default async function DeletePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await panelPageActor(`/installation/users/${encodeURIComponent(id)}/delete`);
  const facts = await accountDeletionFacts(actor, id).catch((e) => { if (e instanceof Forbidden || e instanceof Refused) notFound(); throw e; });
  return (
    <PanelShell current="users" title="Delete account" keepOnPhone sub={<><Link href={`/installation/users/${encodeURIComponent(id)}`} className="underline underline-offset-2">Back to the person</Link>. Counts only, never what is in a Workspace.</>}>
      <DeleteWithWorkspaces userId={id} who={facts.name || facts.email || "This person"} email={facts.email} facts={facts.delete} leave={facts.leave} stays={facts.stays} />
    </PanelShell>
  );
}
