// The Workflows page (GLOSSARY: Workflow): all of them at a glance. One Workflow is at /workflows/[id].
import { redirect } from "next/navigation";
import { format } from "date-fns";
import { currentActor } from "@/lib/viewer";
import { getProfiles, getYearStart } from "@/lib/data";
import { workflowsView } from "@ziffr/core/page-data";
import { workflowSchedule } from "@ziffr/core/workflows";
import { overviewRow } from "@ziffr/core/workflow-overview";
import { listWorkflowTemplates } from "@ziffr/core/workflow-templates";
import { can } from "@ziffr/core/actor";
import { isDemo } from "@/lib/auth";
import { PageHeader } from "@/components/page-header";
import { DesktopOnly } from "@/components/desktop-only";
import { FromAPack } from "@/components/from-a-pack";
import type { PeriodState, Workflow } from "@ziffr/core/types";
import { NewWorkflowButton } from "./new-workflow";
import { NewWorkflowFromTemplate } from "./templates";
import { Overview } from "./overview";

export default async function WorkflowsPage({ searchParams }: { searchParams: Promise<{ id?: string; asOf?: string }> }) {
  const sp = await searchParams;
  const asOfGiven = sp.asOf && /^\d{4}-\d{2}-\d{2}$/.test(sp.asOf) ? sp.asOf : null;
  // Old links name the Workflow in the query (emails and notices hold them): its own page answers them.
  if (sp.id && /^\d{1,9}$/.test(sp.id)) redirect(`/workflows/${sp.id}${asOfGiven ? `?asOf=${asOfGiven}` : ""}`);
  const actor = await currentActor();
  const [people, { workflows, states, metrics, assigned }, demo, yearStart, templates] = await Promise.all([getProfiles(), workflowsView(actor), isDemo(), getYearStart(), listWorkflowTemplates(actor)]);
  const today = demo ? (asOfGiven ?? format(new Date(), "yyyy-MM-dd")) : (await workflowSchedule(actor)).today;
  const on = new Map(assigned.map((a) => [a.id, a.workflow_id]));
  // Only Metrics this viewer may see (the core's list), so every count here is theirs to know.
  const listed = (workflows as Workflow[]).map((w) => {
    const its = metrics.filter((m) => on.get(m.id) === w.id);
    const ids = new Set(its.map((m) => m.id));
    return { id: w.id, name: w.name, owner: people.find((p) => p.id === w.owner_id)?.name.split(" ")[0] ?? "Someone", row: overviewRow(w.config, its, (states as PeriodState[]).filter((s) => ids.has(s.metric_id)), today, yearStart) };
  });
  const canCreate = can(actor, "create");
  return (
    <>
      <PageHeader title="Workflows" sub="Who is asked for a value, when they are reminded, and who approves it, each period.">
        {canCreate && <NewWorkflowButton />}
        {canCreate && templates.length > 0 && <NewWorkflowFromTemplate templates={templates} people={people.filter((p) => !p.contact).map((p) => ({ id: p.id, name: p.name, guest: p.role === "guest" }))} />}
        {listed.length > 0 && <FromAPack />}
      </PageHeader>
      <DesktopOnly path="/workflows" />
      {listed.length > 0 ? <Overview workflows={listed} /> : <><p className="mb-3 text-sm text-muted-foreground">No Workflows yet.</p><FromAPack start /></>}
    </>
  );
}
