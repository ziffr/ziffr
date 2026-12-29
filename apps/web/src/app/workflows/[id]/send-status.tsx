"use client";
// How a Workflow's Send Snapshot step stands, period by period (spec 0139; GLOSSARY: Send Snapshot): waiting with what is missing,
// sent, sent with gaps, or not sent and why. The core gives only what the viewer may see (snapshotStepStatus); only the
// Workflow's owner gets the two buttons, and the core checks that again.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { shown, unwrap } from "@/lib/action-error";
import { remindMissing, sendSnapshotNow } from "@/app/workflow-actions";
import { MissingLines } from "@/components/missing-box";
import { useConfirm } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import { formatDate } from "@ziffr/core/format";
import type { NotSentWhy, SnapshotStepPeriod } from "@ziffr/core/snapshot-status";

/** The state in a word or three. */
const SEND_STATE: Record<SnapshotStepPeriod["state"], string> = { waiting: "Waiting", sent: "Sent, complete", gaps: "Sent with gaps", not_sent: "Not sent" };

const things = (n: number) => `${n} thing${n === 1 ? "" : "s"} missing`;

/** Why a period was not sent, and what to do about it. */
function whyWords(why: NotSentWhy, dashboard: string | null): string {
  switch (why) {
    case "lost": return `The Workflow's owner no longer edits ${dashboard ? `“${dashboard}”` : "the dashboard"}, or no longer sees every Metric on it. Pick a dashboard in the step, and it goes at the next run.`;
    case "draft": return "The Snapshot of this period is still a draft that someone wrote in. Show it, and it goes at the next run.";
    case "failed": return "Something went wrong while sending. Not everyone got the link.";
    case "late": return "The period was not complete within 60 days, so Ziffr stopped waiting.";
    case "archived": return `${dashboard ? `“${dashboard}”` : "The dashboard"} is archived, so nothing is sent. Bring it back under Content, and it goes at the next run.`;
    case "setup": return "The step has no dashboard, or nobody to send it to.";
  }
}

/** The status rows; nothing when the Workflow has no step that sends, or no period yet. */
export function SendStatus({ workflowId, periods }: { workflowId: number; periods: SnapshotStepPeriod[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const { confirm, dialog } = useConfirm();
  if (!periods.length) return null;
  const run = (f: () => Promise<string>) => start(async () => { try { toast.success(await f()); router.refresh(); } catch (err) { toast.error("Not done", { description: shown(err) }); } });
  const sendNow = async (p: SnapshotStepPeriod) => {
    const n = p.lines.length;
    if (await confirm({ title: n ? `Send ${p.label} with ${things(n)}?` : `Send ${p.label} now?`, description: `${n ? "The Snapshot will list what is missing. " : ""}It closes the period on the dashboard: one Closing Snapshot is taken and sent. This cannot be undone.`, confirmLabel: "Send now", cancelLabel: "Keep waiting" })) {
      run(async () => { unwrap(await sendSnapshotNow(workflowId, p.period)); return `The Snapshot of ${p.label} is sent`; });
    }
  };
  return (
    <section aria-label="Snapshots of this workflow">
      {dialog}
      <h2 className="text-sm font-semibold">Snapshots sent</h2>
      <ul className="mt-2 divide-y divide-border text-sm">
        {periods.map((p) => (
          <li key={p.period} className="space-y-2 py-3">
            <p className="flex flex-wrap items-baseline gap-x-2">
              <span className="font-medium">{p.label}</span>
              <span className={p.state === "not_sent" ? "text-destructive" : "text-muted-foreground"}>{SEND_STATE[p.state]}</span>
              {p.sentAt && <span className="text-muted-foreground">{formatDate(p.sentAt)}{p.people !== null && ` · ${p.people} ${p.people === 1 ? "person" : "people"}`}</span>}
            </p>
            {p.state === "waiting" && <p className="text-muted-foreground">{p.lines.length ? `${things(p.lines.length)}. ` : "Not everything is in yet. "}{p.latest ? `Goes out on ${formatDate(p.latest)} at the latest.` : "It keeps waiting until everything is in."}</p>}
            {p.state === "not_sent" && <p className="text-muted-foreground">{p.why ? whyWords(p.why, p.dashboard) : "The Workflow's owner can see why."}</p>}
            {p.lines.length > 0 && <MissingLines lines={p.lines} now={p.state === "waiting" || p.state === "not_sent"} />}
            {(p.canAct || p.snapshotId !== null) && (
              <div className="flex flex-wrap gap-2">
                {p.canAct && p.lines.length > 0 && <Button variant="outline" disabled={pending} className="max-md:min-h-11" onClick={() => run(async () => { const n = unwrap(await remindMissing(workflowId, p.period)); return n ? `${n} ${n === 1 ? "person" : "people"} reminded` : "Nobody to remind: whoever is asked was reminded today, or nobody is asked"; })}>Remind them</Button>}
                {p.canAct && <Button variant="outline" disabled={pending} className="max-md:min-h-11" onClick={() => sendNow(p)}>Send now</Button>}
                {p.snapshotId !== null && p.dashboardId !== null && <Link className="inline-flex min-h-11 items-center underline underline-offset-2" href={`/dashboards/${p.dashboardId}/snapshots/${p.snapshotId}`}>Open Snapshot</Link>}
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
