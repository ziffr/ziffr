"use client";
// Run now on a Feed (GLOSSARY: Feed, Run now; spec 0149): where Ziffr calls the Feed's automation, the button, and how
// the last run stands. Owners and Admins only; the core checks every action again.
import { useCallback, useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { unwrap } from "@/lib/action-error";
import { acceptFeedRunSuggestion, dismissFeedSuggestion, feedRunState, replaceFeedSecret, runFeed, saveFeedRunAddress } from "@/app/feed-actions";
import type { FeedRunInfo } from "@ziffr/core/feed-run";
import { callTime } from "@/components/recent-calls";

type Run = Pick<FeedRunInfo, "state" | "asked_at" | "failure">;

const SAID: Record<FeedRunInfo["state"], (i: Run) => string> = {
  never: () => "Not run from here yet.",
  failed: (i) => `The automation could not be called: ${i.failure ?? "no answer"}`,
  asked: (i) => `Asked ${i.asked_at ? callTime(i.asked_at) : "just now"}. Waiting for the values.`,
  arrived: () => "The values arrived.",
  nothing: () => "Asked, but nothing has arrived. Check that the automation is switched on and that the downloaded file is the current one.",
};

/** How the last run stands, in words. */
export const runSaid = (r: Run) => SAID[r.state](r);

/** The Run now part of a Feed's panel. */
export function FeedRunPanel({ feedId }: { feedId: string }) {
  const [info, setInfo] = useState<FeedRunInfo | null>(null);
  const [address, setAddress] = useState("");
  const [busy, start] = useTransition();
  const [replacing, setReplacing] = useState(false);
  const load = useCallback(async () => {
    const next = await unwrap(await feedRunState(feedId));
    setInfo(next);
    setAddress(next.url);
  }, [feedId]);
  useEffect(() => {
    start(async () => { await load().catch(() => setInfo(null)); });
  }, [load]);
  const run = (f: () => Promise<unknown>) => start(async () => {
    try {
      await f();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "That did not work.");
    }
    await load().catch(() => {});
  });
  if (!info) return null;
  return (
    <div className="space-y-2 border-t border-border pt-3">
      <p className="font-medium">Run now</p>
      {info.suggested && (
        <div className="space-y-2 rounded-md border border-border p-3">
          <p>This Feed suggests where Ziffr should call its automation. Nothing is called until you accept it.</p>
          <p className="font-mono [overflow-wrap:anywhere]">{info.suggested}</p>
          {info.url && <p className="text-muted-foreground">Accepting replaces the address below.</p>}
          <p className="text-base">Ziffr would call the server <strong className="[overflow-wrap:anywhere]">{new URL(info.suggested).host}</strong></p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" className="min-h-11" disabled={busy} onClick={() => run(async () => unwrap(await acceptFeedRunSuggestion(feedId, info.suggested)))}>Accept address</Button>
            <Button type="button" variant="outline" className="min-h-11" disabled={busy} onClick={() => run(async () => unwrap(await dismissFeedSuggestion(feedId)))}>Dismiss</Button>
          </div>
        </div>
      )}
      <Field>
        <FieldLabel htmlFor={`run-${feedId}`}>Where Ziffr calls the automation</FieldLabel>
        <Input id={`run-${feedId}`} className="h-11 text-base" type="url" inputMode="url" placeholder="Paste the address of the “Ziffr asks” step" value={address} onChange={(e) => setAddress(e.target.value)} />
      </Field>
      <p className="text-muted-foreground">Download the automation file after making this Feed, so that it knows Ziffr&apos;s signature. Testing an address runs the automation once.</p>
      <div className="flex flex-wrap gap-2">
        {address !== info.url && <Button type="button" className="min-h-11" disabled={busy} onClick={() => run(async () => unwrap(await saveFeedRunAddress(feedId, address)))}>{address.trim() ? "Save and test" : "Remove the address"}</Button>}
        {info.url && address === info.url && <Button type="button" variant="outline" className="min-h-11" disabled={busy} onClick={() => run(async () => unwrap(await runFeed(feedId)))}>Run now</Button>}
        {info.state === "asked" && <Button type="button" variant="ghost" className="min-h-11" disabled={busy} onClick={() => run(load)}>Check again</Button>}
      </div>
      <p role="status" className={info.state === "failed" || info.state === "nothing" ? "text-destructive" : "text-muted-foreground"}>{SAID[info.state](info)}</p>
      {info.hasSecret && (replacing ? (
        <div className="space-y-2 rounded-md border border-border p-3">
          <p>Ziffr stops using the old secret at once. Download the automation file again and use it in place of the old one, or Run now does not work.</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" className="min-h-11" disabled={busy} onClick={() => run(async () => { unwrap(await replaceFeedSecret(feedId)); setReplacing(false); toast.success("Replaced. Download the automation file again."); })}>Replace now</Button>
            <Button type="button" variant="ghost" className="min-h-11" onClick={() => setReplacing(false)}>Cancel</Button>
          </div>
        </div>
      ) : (
        <Button type="button" variant="ghost" className="min-h-11" onClick={() => setReplacing(true)}>Replace the secret</Button>
      ))}
    </div>
  );
}
