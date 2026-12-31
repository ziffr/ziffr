"use client";
// Run now on a Metric's Quick Look (GLOSSARY: Feed, Run now, Quick Look; spec 0149): one button per Feed of the Metric
// with how its last run stands. The core shows it to Owners and Admins only and checks the run again.
import { useCallback, useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import type { MetricFeedRun } from "@ziffr/core/feed-run";
import { metricFeedRuns, runFeed } from "@/app/feed-actions";
import { runSaid } from "@/app/settings/feeds/feed-run-panel";
import { Button } from "@/components/ui/button";
import { isActionError, unwrap } from "@/lib/action-error";

/** The Run now part of a Quick Look; nothing where the person cannot run a Feed of this Metric. */
export function MetricFeedRuns({ slug }: { slug: string }) {
  const [runs, setRuns] = useState<MetricFeedRun[]>([]);
  const [busy, start] = useTransition();
  const load = useCallback(async () => {
    const next = await metricFeedRuns(slug);
    setRuns(isActionError(next) ? [] : next);
  }, [slug]);
  useEffect(() => {
    start(async () => { await load().catch(() => setRuns([])); });
  }, [load]);
  const run = (feedId: string) => start(async () => {
    try {
      unwrap(await runFeed(feedId));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "That did not work.");
    }
    await load().catch(() => {});
  });
  return runs.map((r) => (
    <div key={r.feedId} className="space-y-1 text-sm">
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" className="min-h-11 max-w-full whitespace-normal" disabled={busy} onClick={() => run(r.feedId)}>{runs.length > 1 ? `Run ${r.name} now` : "Run now"}</Button>
        {r.state === "asked" && <Button type="button" variant="ghost" className="min-h-11" disabled={busy} onClick={() => start(async () => { await load().catch(() => {}); })}>Check again</Button>}
      </div>
      {r.waiting && <p className="text-muted-foreground">{runs.length > 1 ? `${r.name}: an address is waiting.` : "An address is waiting."} Accept or dismiss it on the Feed.</p>}
      <p role="status" className={r.state === "failed" || r.state === "nothing" ? "text-destructive [overflow-wrap:anywhere]" : "text-muted-foreground"}>{runSaid(r)}</p>
    </div>
  ));
}
