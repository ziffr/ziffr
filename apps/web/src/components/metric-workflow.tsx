"use client";
// A metric's Workflow on its page (GLOSSARY: Workflow, Stand-in, Lock): which one, where the last period is,
// who stands in for whom, and locking by hand.
import { shown, unwrap } from "@/lib/action-error";
import { useTransition } from "react";
import { toast } from "sonner";
import { GitPullRequestArrow } from "lucide-react";
import { PageCard } from "@/components/page-templates";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { setMetricWorkflow } from "@/app/workflow-actions";
import { dueDate } from "@ziffr/core/workflow-rules";
import { formatDate } from "@ziffr/core/format";
import type { Metric, PeriodState, Workflow } from "@ziffr/core/types";
import type { FillInOffer } from "@ziffr/core/fill-in-offer";
import type { NumberStyle } from "@ziffr/core/number-style";
import { FillIn } from "@/app/metrics/[slug]/fill-in";
import { periodLabel, type YearStart } from "@ziffr/core/periods";
import { useRouter } from "next/navigation";
import { PhoneAwareLink, usePhoneMenu } from "@/components/phone-menu";

/** The dropdown value that leads to the Workflows page instead of choosing a Workflow. */
const NEW = "new";

const STATE: Record<PeriodState["state"], string> = { asked: "asked, waiting for the value", submitted: "in, not approved yet", approval: "waiting for approval", published: "published", locked: "published and locked" };

export function MetricWorkflow({ metric, workflowId, workflows, period, state, isOwner, yearStart, fillIn, numberStyle }: {
  metric: Metric; yearStart: YearStart; workflowId: number | null; workflows: Workflow[]; period: string; state: PeriodState | null;
  isOwner: boolean;
  /** Whom the viewer may fill in for in this period (fill-in-offer.ts), null for nobody. */
  fillIn: FillInOffer | null;
  numberStyle: NumberStyle;
}) {
  const [pending, start] = useTransition();
  const router = useRouter();
  const { hides } = usePhoneMenu();
  const wf = workflows.find((w) => w.id === workflowId);
  const run = (f: () => Promise<unknown>, ok?: string) => start(async () => { try { unwrap(await f()); if (ok) toast.success(ok); } catch (err) { toast.error("Not done", { description: shown(err) }); } });
  return (
    <PageCard title={<span className="flex items-center gap-2"><GitPullRequestArrow aria-hidden className="size-4" /> Workflow</span>}>
      <NativeSelect aria-label="Workflow" disabled={!isOwner || pending} value={workflowId ?? ""} onChange={(e) => { if (e.target.value === NEW) { router.push("/workflows"); return; } run(() => setMetricWorkflow(metric.id, e.target.value ? Number(e.target.value) : null), "Workflow set"); }} className="w-full">
        <NativeSelectOption value="">None: values publish as they come</NativeSelectOption>
        {workflows.map((w) => <NativeSelectOption key={w.id} value={w.id}>{w.name}</NativeSelectOption>)}
        {/* Making one happens on the Workflows page, which a phone is not offered. */}
        {isOwner && !hides("/workflows") && <NativeSelectOption value={NEW}>Create a Workflow…</NativeSelectOption>}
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
    </PageCard>
  );
}
