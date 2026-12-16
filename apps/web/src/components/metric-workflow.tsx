"use client";
// A metric's Workflow on its page (GLOSSARY: Workflow, Stand-in, Lock): which one, where the last period is,
// who stands in for whom, and locking by hand.
import { shown, unwrap } from "@/lib/action-error";
import { useTransition } from "react";
import { toast } from "sonner";
import { GitPullRequestArrow, Lock, LockOpen } from "lucide-react";
import { PageCard } from "@/components/page-templates";
import { Button } from "@/components/ui/button";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { lockPeriod, setMetricWorkflow, setStandIn } from "@/app/workflow-actions";
import { dueDate } from "@ziffr/core/workflow-rules";
import { formatDate } from "@ziffr/core/format";
import type { Metric, PeriodState, Profile, Workflow } from "@ziffr/core/types";
import type { FillInOffer } from "@ziffr/core/fill-in-offer";
import type { NumberStyle } from "@ziffr/core/number-style";
import { FillIn } from "@/app/metrics/[slug]/fill-in";
import { periodLabel, type YearStart } from "@ziffr/core/periods";
import { PhoneAwareLink } from "@/components/phone-menu";

const STATE: Record<PeriodState["state"], string> = { asked: "asked, waiting for the value", submitted: "in, not approved yet", approval: "waiting for approval", published: "published", locked: "published and locked" };

export function MetricWorkflow({ metric, workflowId, workflows, period, state, tokens, people, isOwner, yearStart, fillIn, guestStandIn, numberStyle }: {
  metric: Metric; yearStart: YearStart; workflowId: number | null; workflows: Workflow[]; period: string; state: PeriodState | null;
  tokens: { submitter_id: string; stand_in_id: string | null }[]; people: Profile[]; isOwner: boolean;
  /** Whom the viewer may fill in for in this period (fill-in-offer.ts), null for nobody. */
  fillIn: FillInOffer | null;
  /** Guests already chosen as Stand-ins, by the Submitter they stand in for. */
  guestStandIn: Record<string, string>;
  numberStyle: NumberStyle;
}) {
  const [pending, start] = useTransition();
  const wf = workflows.find((w) => w.id === workflowId);
  const name = (id: string | null) => people.find((p) => p.id === id)?.name.split(" ")[0] ?? "nobody";
  const run = (f: () => Promise<unknown>, ok?: string) => start(async () => { try { unwrap(await f()); if (ok) toast.success(ok); } catch (err) { toast.error("Not done", { description: shown(err) }); } });
  return (
    <PageCard title={<span className="flex items-center gap-2"><GitPullRequestArrow aria-hidden className="size-4" /> Workflow</span>}>
      <NativeSelect aria-label="Workflow" disabled={!isOwner || pending} value={workflowId ?? ""} onChange={(e) => run(() => setMetricWorkflow(metric.id, e.target.value ? Number(e.target.value) : null), "Workflow set")} className="w-full">
        <NativeSelectOption value="">None: values publish as they come</NativeSelectOption>
        {workflows.map((w) => <NativeSelectOption key={w.id} value={w.id}>{w.name}</NativeSelectOption>)}
      </NativeSelect>
      {wf && (
        <div className="mt-3 space-y-1 text-xs">
          <p><span className="font-medium">{periodLabel(period, metric.period, yearStart)}</span>, due {formatDate(dueDate(period, metric.period, wf.config))}: {state ? (state.state === "submitted" && state.so_far ? "so far, final after the due date" : STATE[state.state]) : "not started"}.</p>
          {state?.note && <p className="text-muted-foreground">{state.note}</p>}
          <PhoneAwareLink instead={<span>{wf.name}</span>} href={`/workflows?id=${wf.id}`} className="underline">Open {wf.name}</PhoneAwareLink>
        </div>
      )}
      {fillIn && (
        <div className="mt-3">
          <FillIn offer={fillIn} metricName={metric.name} periodLabel={periodLabel(period, metric.period, yearStart)} placeholder={metric.unit || "Value"} numberStyle={numberStyle} />
        </div>
      )}
      {isOwner && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-border pt-3 text-xs">
          {state?.state !== "approval" && state?.state !== "submitted" && <span className="text-muted-foreground">{state?.state === "locked" ? `${periodLabel(period, metric.period, yearStart)} is locked: nobody can change it.` : `Lock ${periodLabel(period, metric.period, yearStart)} once its figure is final, so nobody can change it.`}</span>}
          {state?.state === "locked" ? (
            <Button size="sm" variant="outline" disabled={pending} onClick={() => { const r = window.prompt(`Why unlock ${periodLabel(period, metric.period, yearStart)}? It shows in the history.`); if (r) run(() => lockPeriod(metric.id, period, false, r), "Unlocked"); }}><LockOpen aria-hidden /> Unlock {periodLabel(period, metric.period, yearStart, true)}</Button>
          ) : state?.state === "approval" || state?.state === "submitted" ? (
            // A Lock never stands in for an Approval (the core refuses it too): say why there is no Lock button.
            <p className="text-muted-foreground">{periodLabel(period, metric.period, yearStart)} can be locked once its {state.state === "submitted" && state.so_far ? "total is final" : "value is approved"}.</p>
          ) : (
            <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => lockPeriod(metric.id, period, true), "Locked")}><Lock aria-hidden /> Lock {periodLabel(period, metric.period, yearStart, true)}</Button>
          )}
        </div>
      )}
      {tokens.length > 0 && (
        <div className="mt-4 border-t border-border pt-3">
          <div className="mb-1.5 text-xs font-medium">Stand-ins</div>
          <ul className="space-y-1.5">
            {tokens.map((t) => (
              <li key={t.submitter_id} className="grid grid-cols-[5rem_minmax(0,1fr)] items-center gap-2 text-xs">
                <span>For {name(t.submitter_id)}</span>
                <NativeSelect size="sm" aria-label={`Stand-in for ${name(t.submitter_id)}`} disabled={!isOwner || pending} value={t.stand_in_id ?? ""} onChange={(e) => run(() => setStandIn(metric.id, t.submitter_id, e.target.value || null))} className="w-full">
                  <NativeSelectOption value="">Nobody</NativeSelectOption>
                  {people.filter((p) => p.id !== t.submitter_id).map((p) => <NativeSelectOption key={p.id} value={p.id}>{p.name}</NativeSelectOption>)}
                </NativeSelect>
                {guestStandIn[t.submitter_id] && <span className="col-span-2 text-muted-foreground">A Guest cannot fill in for {name(t.submitter_id)}: choose another Stand-in.</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </PageCard>
  );
}
