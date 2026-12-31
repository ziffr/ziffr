// One Workflow (GLOSSARY: Workflow). Everything here is what the core says this viewer may see.
import { snapshotStepStatus } from "@ziffr/core/snapshot-status";
import { redirect } from "next/navigation";
import { format } from "date-fns";
import { promoteHref } from "@/lib/promote";
import { currentActor } from "@/lib/viewer";
import { getNumberStyle, getProfiles, getYearStart } from "@/lib/data";
import { workflowsView } from "@ziffr/core/page-data";
import { standInChoices, workflowAskingRun, workflowRunHistory, workflowSchedule } from "@ziffr/core/workflows";
import { periodTimeline, workflowPeriods } from "@ziffr/core/period-timeline";
import { workflowFillIns } from "@ziffr/core/fill-in-offer";
import { handOverOffer } from "@ziffr/core/approval-hand-over";
import { listWorkflowTemplates } from "@ziffr/core/workflow-templates";
import { can } from "@ziffr/core/actor";
import { tellEditorFacts } from "@ziffr/core/tell";
import { workflowStartChoices } from "@ziffr/core/workflow-webhook-start";
import { checklistPausedWhy } from "@ziffr/core/checklist";
import { snapshotDashboardChoices } from "@ziffr/core/send-snapshot";
import { isDemo } from "@/lib/auth";
import { PageHeader } from "@/components/page-header";
import { DesktopOnly } from "@/components/desktop-only";
import type { PeriodState, Workflow } from "@ziffr/core/types";
import { WorkflowScreen } from "./screen";

export default async function WorkflowPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string; asOf?: string }> }) {
  const [{ id }, sp, actor] = await Promise.all([params, searchParams, currentActor()]);
  const viewer = actor.personId;
  // Only Metrics this viewer may see, decided in the core, and only what the page shows of them.
  const [people, { workflows, states, tokens, feeds, metrics: seen, assigned }, demo, yearStart] = await Promise.all([getProfiles(), workflowsView(actor), isDemo(), getYearStart()]);
  const list = workflows as Workflow[];
  const current = list.find((w) => String(w.id) === id);
  // Missing, another Workspace's or not a Guest's to know: all the same, back to the overview.
  if (!current) redirect("/workflows");
  // The waiting Approvals of this Workflow's Metrics that this viewer may move; only Metrics they see are asked about.
  const onCurrent = new Set(assigned.filter((a) => a.workflow_id === current.id).map((a) => a.id));
  // A real workspace runs on the clock; the demo pretends a day instead.
  const [schedule, history, askingRun, timelines, handOvers, promote, templates, tellFacts, checklistPaused, dashboards, numberStyle, standIns, fillIns, sendPeriods, startChoices] = await Promise.all([
    demo ? null : workflowSchedule(actor),
    demo ? [] : workflowRunHistory(actor, current.id),
    current.config.asking && !demo ? workflowAskingRun(actor, current.id) : null,
    // The periods of the Workflow, each as this viewer may see it; the core leaves out what they may not.
    workflowPeriods(actor, current.id, 4).then((periods) => Promise.all(periods.map((p) => periodTimeline(actor, current.id, p)))),
    Promise.all((states as PeriodState[])
      .filter((s) => s.state === "approval" && onCurrent.has(s.metric_id) && seen.some((m) => m.id === s.metric_id))
      .map((s) => handOverOffer(actor, s.metric_id, s.period_start))).then((ids) => ids.filter((x): x is number => x !== null)),
    promoteHref("workflow", current.id),
    listWorkflowTemplates(actor),
    tellEditorFacts(actor, current.id),
    checklistPausedWhy(actor, current.id),
    snapshotDashboardChoices(actor),
    getNumberStyle(),
    // Only for the Workflow's owner: who sees every Metric on it and which saved Stand-in does not, decided in the core.
    current.owner_id === viewer ? standInChoices(actor, current.id) : null,
    workflowFillIns(actor, current.id),
    // How its Send Snapshot step stands, period by period: only what this viewer may see of it.
    snapshotStepStatus(actor, current.id),
    // Who may start it by a Webhook call: null unless this person may set that.
    workflowStartChoices(actor, current.id),
  ]);
  // "mine" is what setMetricWorkflow checks in the core (the owner, not a Derived Metric); the screen only offers those.
  const metrics = seen.map((m) => ({ id: m.id, name: m.name, slug: m.slug, period: m.period, unit: m.unit, mine: m.owner_id === viewer && !m.formula, asked: !m.formula && !m.archived_at, workflow_id: assigned.find((a) => a.id === m.id)?.workflow_id ?? null }));
  const asOf = sp.asOf && /^\d{4}-\d{2}-\d{2}$/.test(sp.asOf) ? sp.asOf : format(new Date(), "yyyy-MM-dd");
  return (
    <>
      <PageHeader title={current.name} sub="Who is asked for a value, when they are reminded, and who approves it, each period." />
      {/* "Look at it" opens the Workflow's steps. */}
      <DesktopOnly path={`/workflows/${current.id}`} look={`/workflows/${current.id}#workflow-steps`} />
      <WorkflowScreen
        key={`${current.id}-${current.updated_at}`}
        viewer={viewer}
        promote={promote}
        sendPeriods={sendPeriods}
        people={people}
        metrics={metrics}
        workflows={list}
        current={current}
        states={states as PeriodState[]}
        tokens={tokens}
        feeds={feeds}
        asOf={schedule ? schedule.today : asOf}
        schedule={schedule}
        askingRun={askingRun}
        history={history}
        tab={sp.tab}
        canRun={actor.role === "owner" || actor.role === "admin"}
        yearStart={yearStart}
        templates={templates}
        canCreate={can(actor, "create")}
        timelines={timelines}
        tellFacts={tellFacts}
        startChoices={startChoices}
        checklistPaused={checklistPaused}
        dashboards={dashboards}
        numberStyle={numberStyle}
        handOvers={handOvers}
        standInChoices={standIns}
        fillIns={fillIns}
      />
    </>
  );
}
