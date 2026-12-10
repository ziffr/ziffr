"use client";
// The two things a member may do with an Offered Metric (GLOSSARY: Offered Metric, Dashboard, Analysis Canvas; spec 0100 ticket 12): put it on one of their
// own Dashboards, and take it to Analyze. Both go through server actions that call the core, which checks the Offer again; nothing here changes the Metric.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { canvasAdd, placeWidget } from "../../../canvas-actions";

/** "Add to a Dashboard" (a pick of the Dashboards this person may change) and "Analyse"; says plainly when the core refuses. */
export function OfferedActions({ id, dashboards }: { id: number; dashboards: { id: number; name: string }[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [pick, setPick] = useState(dashboards[0]?.id ?? 0);
  const [said, setSaid] = useState<string | null>(null);
  // The result of an action is `{ ok }` or `{ error }`; the words are the core's, never made up here.
  const run = (go: () => Promise<unknown>, then: () => void, done: string) =>
    start(async () => {
      const r = (await go()) as { error?: string } | undefined;
      if (r?.error) setSaid(r.error);
      else { setSaid(done); then(); }
    });
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {dashboards.length > 0 && (
          <>
            <label htmlFor="offered-dashboard" className="sr-only">Dashboard</label>
            <select id="offered-dashboard" value={pick} onChange={(e) => setPick(Number(e.target.value))} className="h-11 min-w-0 max-w-full rounded-[var(--radius-control)] border border-border bg-background px-3 text-base sm:h-9 sm:text-sm">
              {dashboards.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
            <Button type="button" variant="outline" disabled={pending} className="max-sm:h-11" onClick={() => run(() => placeWidget(pick, { type: "metric", id }), () => router.refresh(), "Added to the Dashboard.")}>Add to a Dashboard</Button>
          </>
        )}
        <Button type="button" disabled={pending} className="max-sm:h-11" onClick={() => run(() => canvasAdd([id]), () => router.push("/analyze"), "Added to Analyze.")}>Analyse</Button>
      </div>
      {said && <p role="status" className="text-sm text-muted-foreground">{said}</p>}
    </div>
  );
}
