"use client";
// "Connect n8n" on an accepted flow (spec 0142; GLOSSARY: Starter Kit, Feed, Feed Key): pick the Metric and the Feed, then
// one click makes the key and hands over the filled flow. The key lives in this component's memory only, shown this once.
import { Copy, Download, Workflow } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { save } from "@/lib/save-file";
import type { KitConnectPlan } from "@ziffr/core/kit-connect";
import { connectFlow, planConnect } from "./actions";
import { useRun } from "./use-run";

type Made = { file: string; text: string; key: { secret: string; expiresOn: string }; feed: { name: string }; todo: { node: string; text: string }[] };
const TAP = "max-md:min-h-11 pointer-coarse:min-h-11";
const FIELD = "w-full text-base sm:w-72 md:text-sm [&>select]:max-md:h-11 [&>select]:pointer-coarse:h-11";

/** The button on one flow, and the step it opens. */
export function ConnectN8n({ offerId, file, name }: { offerId: string; file: string; name: string }) {
  const { pending, run } = useRun();
  const [plan, setPlan] = useState<KitConnectPlan | null>(null);
  const [metrics, setMetrics] = useState<Record<string, number>>({});
  const [feed, setFeed] = useState("");
  const [feedName, setFeedName] = useState("");
  const [made, setMade] = useState<Made | null>(null);

  const open = () => run(() => planConnect(offerId, file), undefined, (found) => {
    // The kit's own Metrics come first, so each slot starts on one of them.
    const own = found.metrics.filter((m) => m.fromKit);
    setMetrics(Object.fromEntries(found.slots.map((s, i) => [s, (own[i] ?? own[0] ?? found.metrics[0])?.id ?? 0])));
    setPlan(found);
  });
  const make = () => run(() => connectFlow({ offerId, file, metrics, feedId: feed, feedName: feedName || name }), undefined, (done) => {
    setMade(done);
    save(done.file, done.text, "application/json");
  });
  const copy = (text: string) => void navigator.clipboard?.writeText(text).then(() => toast.success("Copied"), () => toast.error("Not copied", { description: "Select it and copy by hand." }));

  if (!plan) return <Button className="max-sm:h-11" disabled={pending} onClick={open} aria-label={`Connect n8n: ${name}`}><Workflow aria-hidden /> Connect n8n</Button>;
  if (made) return (
    <div role="status" className="w-full space-y-2 rounded-md border border-border p-3 text-sm">
      <p className="break-words">The flow is downloaded. In n8n, import the file (Workflows, then “Import from File”). It is switched off. The Feed “{made.feed.name}” was made ready for it.</p>
      <p>Your key, shown this once (valid until {made.key.expiresOn}). It is already in the file, so keep the file private.</p>
      <p className="flex flex-wrap items-center gap-2">
        <code className="fig break-all rounded bg-muted px-2 py-1">{made.key.secret}</code>
        <Button size="sm" variant="outline" className={TAP} onClick={() => copy(made.key.secret)}><Copy aria-hidden /> Copy</Button>
        <Button size="sm" variant="outline" className={TAP} onClick={() => save(made.file, made.text, "application/json")}><Download aria-hidden /> Download again</Button>
      </p>
      {made.todo.length ? (
        <>
          <p className="font-medium">Still to do in n8n:</p>
          <ul className="list-disc space-y-1 pl-5">{made.todo.map((t, i) => <li key={i} className="break-words">{t.node ? <><span className="font-medium">{t.node}:</span> </> : null}{t.text}</li>)}</ul>
        </>
      ) : <p>Nothing else is left to fill in.</p>}
      <p>Then run it once in n8n, and switch it on.</p>
    </div>
  );
  return (
    <div className="w-full space-y-2 rounded-md border border-border p-3 text-sm">
      {plan.metrics.length === 0 ? <p>There is no Metric you can send values into yet. Add one first, then come back.</p> : (
        <>
          {plan.slots.map((slot) => (
            <label key={slot} className="block space-y-1">
              <span className="block">{plan.slots.length === 1 ? "Metric the flow records into" : `Metric for “${slot}”`}</span>
              <NativeSelect className={FIELD} value={String(metrics[slot] ?? "")} onChange={(e) => setMetrics({ ...metrics, [slot]: Number(e.target.value) })}>
                {plan.metrics.map((m) => <NativeSelectOption key={m.id} value={String(m.id)}>{m.name}{m.fromKit ? " (from this Starter Kit)" : ""}</NativeSelectOption>)}
              </NativeSelect>
            </label>
          ))}
          <label className="block space-y-1">
            <span className="block">Feed</span>
            <NativeSelect className={FIELD} value={feed} onChange={(e) => setFeed(e.target.value)}>
              <NativeSelectOption value="">A new Feed…</NativeSelectOption>
              {plan.feeds.map((f) => <NativeSelectOption key={f.id} value={f.id}>{f.name}</NativeSelectOption>)}
            </NativeSelect>
          </label>
          {!feed && (
            <label className="block space-y-1">
              <span className="block">Name of the new Feed</span>
              <Input className={`${FIELD} ${TAP}`} value={feedName} onChange={(e) => setFeedName(e.target.value)} maxLength={120} placeholder={name} />
            </label>
          )}
          <Button className={TAP} disabled={pending} onClick={make}>Make the Feed and key</Button>
        </>
      )}
    </div>
  );
}
