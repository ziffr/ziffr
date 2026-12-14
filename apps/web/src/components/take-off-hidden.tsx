"use client";
// "Take it off dashboards and decks I can't see" (GLOSSARY: Metric Owner, Share, Dashboard, Deck): in the share sheet's
// "Who has access", for the Metric's owner when dashboards or decks they cannot see still show their Metric (for example after
// they stopped sharing it). Counts only, never names. The core decides who may; for anyone else the count is zero and nothing shows.
import { useEffect, useState, useTransition } from "react";
import { hiddenPlacementCount, takeMetricOffHidden } from "@/app/access-actions";
import { told } from "@/lib/action-toast";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

type Counts = { dashboards: number; decks: number };

/** What is left, in plain words: "2 dashboards and 1 deck". */
function placesWords({ dashboards, decks }: Counts): string {
  const parts = [dashboards ? `${dashboards} ${dashboards === 1 ? "dashboard" : "dashboards"}` : "", decks ? `${decks} ${decks === 1 ? "deck" : "decks"}` : ""].filter(Boolean);
  return parts.join(" and ");
}

/** The note and the one button; shows nothing while there is nothing to take off. `refreshKey` changes when a Share does, so the count is read again. */
export function TakeOffHidden({ metricId, refreshKey, onDone }: { metricId: number; refreshKey: unknown; onDone: () => unknown }) {
  const [counts, setCounts] = useState<Counts>({ dashboards: 0, decks: 0 });
  const [said, setSaid] = useState<string | null>(null);
  const [pending, start] = useTransition();
  useEffect(() => { hiddenPlacementCount(metricId).then(setCounts).catch(() => setCounts({ dashboards: 0, decks: 0 })); }, [metricId, refreshKey]);
  if (!counts.dashboards && !counts.decks) return said ? <Alert role="status">{said}</Alert> : null;
  return (
    <Alert role="note" className="space-y-2">
      <p className="text-sm">Your Metric is still on {placesWords(counts)} you cannot see. People who have those see it there, even without a Share from you.</p>
      <Button type="button" variant="outline" className="min-h-11 w-full whitespace-normal sm:w-auto" disabled={pending} onClick={() => start(async () => {
        const r = await takeMetricOffHidden(metricId);
        if (told(r, "Not taken off")) return;
        const done = r as Counts;
        setSaid(`Taken off ${placesWords(done) || "nothing"}.`);
        setCounts({ dashboards: 0, decks: 0 });
        await onDone();
      })}>Take it off dashboards and decks I can&apos;t see</Button>
    </Alert>
  );
}
