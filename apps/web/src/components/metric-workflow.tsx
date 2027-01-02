"use client";
// Questions 2 and 3 of a Metric's Settings tab (GLOSSARY: Workflow, Approval): whether it is asked for every period,
// whether someone approves what arrives, and which Workflow does that. Every change goes to the core, which decides who may.
import { shown, unwrap } from "@/lib/action-error";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Checkbox } from "@/components/ui/checkbox";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { SeparateWorkflow, useConfirmed } from "@/app/metrics/[slug]/settings-controls";
import { approvalOf } from "@/lib/approval-of";
import { askOnRhythm } from "@/app/schedule/actions";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { setMetricApproval, setMetricWorkflow } from "@/app/workflow-actions";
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

/** Runs one action, says how it went and reads the page again. */
function useRun() {
  const [pending, start] = useTransition();
  const router = useRouter();
  const run = (f: () => Promise<unknown>, ok: string) => start(async () => { try { unwrap(await f() as Parameters<typeof unwrap>[0]); toast.success(ok); router.refresh(); } catch (err) { toast.error("Not done", { description: shown(err) }); } });
  return { pending, run };
}

/** "Ask every month": on puts the Metric on a rhythm, off takes its Workflow away. */
export function AskEvery({ metricId, span, on, says, disabled, why }: { metricId: number; span: string; on: boolean; /** When, how and the next date. */ says: string | null; disabled: boolean; why: string | null }) {
  const { pending, run } = useRun();
  return (
    <div>
      <label className="flex min-h-11 items-center gap-3 font-semibold">
        <Checkbox className="size-5 shrink-0" checked={on} disabled={disabled || pending} onCheckedChange={(next) => run(() => next === true ? askOnRhythm(metricId) : setMetricWorkflow(metricId, null), next === true ? "Asking is on" : "Asking is off")} />
        <span>Ask every {span}</span>
      </label>
      {says && <p className="pl-8 text-muted-foreground">{says}</p>}
      {why && <p className="pl-8 text-xs text-muted-foreground">{why}</p>}
    </div>
  );
}

/** "It is published straight away" or "Someone approves it first", who approves, and the Workflow that does it. */
export function ArrivalChoice({ metric, workflowId, workflows, period, state, isOwner, demo, yearStart, fillIn, numberStyle, people, alsoUsedBy, mine }: {
  metric: Metric; yearStart: YearStart; workflowId: number | null; workflows: Workflow[]; period: string; state: PeriodState | null;
  isOwner: boolean; demo: boolean;
  /** Who may be named to approve. */
  people: { id: string; name: string }[];
  /** How many other Metrics this person sees use the same Workflow. */
  alsoUsedBy: number;
  /** Whether the Workflow is this person's own, so a copy of it can be made. */
  mine: boolean;
  /** Whom the viewer may fill in for in this period (fill-in-offer.ts), null for nobody. */
  fillIn: FillInOffer | null;
  numberStyle: NumberStyle;
}) {
  const { pending, run } = useRun();
  const router = useRouter();
  const { hides } = usePhoneMenu();
  const wf = workflows.find((w) => w.id === workflowId);
  const { scope, approvers } = approvalOf(wf?.config);
  const [wants, setWants] = useState(false);
  const approval = useConfirmed();
  const choice = wants ? "approve" : scope === "every" ? "approve" : scope === "unusual" ? "unusual" : "publish";
  const approving = approvers.length > 0 || wants;
  const locked = !isOwner || demo || pending || approval.pending;
  const name = (approver: string, every: boolean) => approval.go((confirmed) => setMetricApproval(metric.id, approver, { every, confirmed }), "Approval set");
  const choose = (v: string) => {
    if (v === "unusual") return;
    if (v === "approve") {
      // Choosing this over "only unusual numbers" is the explicit switch to every number.
      if (scope === "unusual") name(approvers[0]!, true);
      else if (!approvers.length) setWants(true);
      return;
    }
    setWants(false);
    if (approvers.length) approval.go((confirmed) => setMetricApproval(metric.id, null, { confirmed }), "Published straight away from now on");
  };
  const options = [["publish", "It is published straight away", "Everyone who may see this Metric sees it at once."], ["approve", "Someone approves it first", "It is shown to others only after the yes."]];
  if (scope === "unusual") options.push(["unusual", "Only unusual numbers wait for approval", "Every other number is published at once."]);
  const several = approvers.length > 1 ? approvers.map((id) => people.find((p) => p.id === id)?.name ?? "someone").join(", ") : null;
  return (
    <div className="space-y-3">
      <RadioGroup aria-label="What happens when a number arrives" value={choice} onValueChange={(v) => choose(String(v))} disabled={locked}>
        {options.map(([value, label, help]) => (
          <label key={value} className="flex min-h-11 cursor-pointer items-start gap-3">
            <RadioGroupItem value={value!} className="mt-0.5" />
            <span><span className="block">{label}</span><span className="block text-muted-foreground">{help}</span></span>
          </label>
        ))}
      </RadioGroup>
      {approving && (
        <NativeSelect aria-label="Who approves" disabled={locked} className="w-full" value={several ? "several" : approvers[0] ?? ""} onChange={(e) => e.target.value && e.target.value !== "several" && name(e.target.value, false)}>
          <NativeSelectOption value="">Who approves: choose…</NativeSelectOption>
          {several && <NativeSelectOption value="several">Who approves: {several}</NativeSelectOption>}
          {people.map((p) => <NativeSelectOption key={p.id} value={p.id}>Who approves: {p.name}</NativeSelectOption>)}
        </NativeSelect>
      )}
      {approving && <p className="text-xs text-muted-foreground">The Approver will see the numbers they approve.</p>}
      {approval.box}
      {wf && (
        <div className="text-xs text-muted-foreground">
          <p>Workflow: <span className="font-semibold text-foreground">{wf.name}</span>{alsoUsedBy > 0 ? `, also used by ${alsoUsedBy === 1 ? "1 other Metric" : `${alsoUsedBy} other Metrics`}. Editing it changes theirs too.` : ", used by no other Metric you see."} <PhoneAwareLink instead={null} href={`/workflows?id=${wf.id}`} className="underline">Edit</PhoneAwareLink></p>
          {alsoUsedBy > 0 && isOwner && !demo && mine && <div className="pt-1"><SeparateWorkflow metricId={metric.id} workflowId={wf.id} /></div>}
          <p className="pt-1">{periodLabel(period, metric.period, yearStart)}, due {formatDate(dueDate(period, metric.period, wf.config))}: {state ? (state.state === "submitted" && state.so_far ? "so far, final after the due date" : STATE[state.state]) : "not started"}.</p>
          {state?.note && <p>{state.note}</p>}
        </div>
      )}
      {isOwner && !demo && (
        <details className="text-xs">
          <summary className="flex min-h-11 cursor-pointer items-center text-muted-foreground underline">Use another Workflow</summary>
          <NativeSelect aria-label="Workflow" disabled={pending} value={workflowId ?? ""} onChange={(e) => { if (e.target.value === NEW) { router.push("/workflows"); return; } run(() => setMetricWorkflow(metric.id, e.target.value ? Number(e.target.value) : null), "Workflow set"); }} className="w-full">
            <NativeSelectOption value="">None: values publish as they come</NativeSelectOption>
            {workflows.map((w) => <NativeSelectOption key={w.id} value={w.id}>{w.name}</NativeSelectOption>)}
            {/* Making one happens on the Workflows page, which a phone is not offered. */}
            {!hides("/workflows") && <NativeSelectOption value={NEW}>Create a Workflow…</NativeSelectOption>}
          </NativeSelect>
        </details>
      )}
      {fillIn && <FillIn offer={fillIn} metricName={metric.name} periodLabel={periodLabel(period, metric.period, yearStart)} placeholder={metric.unit || "Value"} numberStyle={numberStyle} />}
    </div>
  );
}
