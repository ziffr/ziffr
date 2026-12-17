"use client";
// Locking a period by hand (GLOSSARY: Lock), on the History tab where the periods are: for the Metric's owner, one row
// that locks the current period once its figure is final, or unlocks it again with a reason that shows in the history.
import { useTransition } from "react";
import { toast } from "sonner";
import { Lock, LockOpen } from "lucide-react";
import { shown, unwrap } from "@/lib/action-error";
import { Button } from "@/components/ui/button";
import { lockPeriod } from "@/app/workflow-actions";
import { periodLabel, type YearStart } from "@ziffr/core/periods";
import type { Metric, PeriodState } from "@ziffr/core/types";

/** The lock row (takes only the fields it needs, never the whole Metric: a formula names inputs the viewer may not see); nothing for anyone but the owner, and no Lock button while a value still waits for approval (the core refuses it too). */
export function PeriodLock({ metric, period, state, yearStart, isOwner }: { metric: { id: number; period: Metric["period"]; computed: boolean }; period: string; state: PeriodState | null; yearStart: YearStart; isOwner: boolean }) {
  const [pending, start] = useTransition();
  if (!isOwner || metric.computed) return null;
  const label = periodLabel(period, metric.period, yearStart);
  const short = periodLabel(period, metric.period, yearStart, true);
  const run = (f: () => Promise<unknown>, ok: string) => start(async () => { try { unwrap(await f()); toast.success(ok); } catch (err) { toast.error("Not done", { description: shown(err) }); } });
  const waiting = state?.state === "approval" || state?.state === "submitted";
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-sm">
      <span className="text-muted-foreground">
        {state?.state === "locked" ? `${label} is locked: nobody can change it.` : waiting ? `${label} can be locked once its ${state?.state === "submitted" && state.so_far ? "total is final" : "value is approved"}.` : `Lock ${label} once its figure is final, so nobody can change it.`}
      </span>
      {state?.state === "locked" ? (
        <Button size="sm" variant="outline" disabled={pending} onClick={() => { const r = window.prompt(`Why unlock ${label}? It shows in the history.`); if (r) run(() => lockPeriod(metric.id, period, false, r), "Unlocked"); }}><LockOpen aria-hidden /> Unlock {short}</Button>
      ) : !waiting && (
        <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => lockPeriod(metric.id, period, true), "Locked")}><Lock aria-hidden /> Lock {short}</Button>
      )}
    </div>
  );
}
