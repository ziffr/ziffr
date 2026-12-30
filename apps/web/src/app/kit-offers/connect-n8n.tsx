"use client";
// "Connect n8n" on an accepted flow (spec 0142; GLOSSARY: Starter Kit, Feed, Feed Key, Webhook): pick the Metric (or the
// Webhook), then one click makes the key or secret and hands over the filled flow. Neither is in the file: it lives in this
// component's memory only, shown this once.
import { Copy, Download, Workflow } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOptGroup, NativeSelectOption } from "@/components/ui/native-select";
import { save } from "@/lib/save-file";
import type { KitConnection, KitConnectPlan } from "@ziffr/core/kit-connect";
import { connectFlow, planConnect } from "./actions";
import { useRun } from "./use-run";

const TAP = "max-md:min-h-11 pointer-coarse:min-h-11";
const FIELD = "w-full text-base sm:w-72 md:text-sm [&>select]:max-md:h-11 [&>select]:pointer-coarse:h-11";

/** The button on one flow, and the step it opens. */
export function ConnectN8n({ offerId, file, name }: { offerId: string; file: string; name: string }) {
  const { pending, run } = useRun();
  const [plan, setPlan] = useState<(KitConnectPlan & { n8nAddress: string }) | null>(null);
  const [metrics, setMetrics] = useState<Record<string, number>>({});
  const [feedName, setFeedName] = useState("");
  const [n8nAddress, setAddress] = useState("");
  const [webhookId, setWebhook] = useState("");
  const [made, setMade] = useState<KitConnection | null>(null);

  const open = () => run(() => planConnect(offerId, file), undefined, (found) => {
    // The kit's own Metrics come first, so each slot starts on one of them.
    const own = found.metrics.filter((m) => m.fromKit);
    // Never a Metric the kit did not bring: the person chooses that one.
    setMetrics(Object.fromEntries(found.slots.map((s, i) => [s, (own[i] ?? own[0])?.id ?? 0])));
    setAddress(found.n8nAddress);
    setPlan(found);
  });
  const make = () => run(() => connectFlow({ offerId, file, metrics, feedName, n8nAddress, webhookId }), undefined, (done) => {
    setMade(done);
    save(done.file, done.text, "application/json");
  });
  const copy = (text: string) => void navigator.clipboard?.writeText(text).then(() => toast.success("Copied"), () => toast.error("Not copied", { description: "Select it and copy by hand." }));

  if (!plan) return <Button className="max-sm:h-11" disabled={pending} onClick={open} aria-label={`Connect n8n: ${name}`}><Workflow aria-hidden /> Connect n8n</Button>;
  if (made) {
    const secret = made.kind === "feed" ? `Bearer ${made.key.secret}` : made.webhook.secret;
    return (
      <div role="status" className="w-full space-y-2 rounded-md border border-border p-3 text-sm">
        <p className="break-words">The flow is downloaded. In n8n, create a workflow, open its “…” menu and choose “Import JSON” (older versions say “Import from File”). Pick the file <span className="font-medium break-all">{made.file}</span> from your downloads. It is switched off.{made.kind === "feed" ? ` The Feed “${made.feed.name}” was made ready for it.` : ""}</p>
        {made.kind === "feed" ? (
          <>
            <p>Your key is shown this once (valid until {made.key.expiresOn}). It is not in the file. In n8n, make the login for it:</p>
            <ol className="list-decimal space-y-1 pl-5">
              <li>Import the file first. Then open the first step that calls Ziffr, named under “Still to do” below.</li>
              <li>Press “Connect to Header Auth”. If n8n shows “Select Credential” instead, open it and choose “Create new credential”.</li>
              <li className="break-words">Click the name at the top and call the login <span className="font-medium">{made.credential.name}</span>. n8n puts it on the other Ziffr steps too.</li>
              <li>In “Name” type Authorization. In “Value” paste the text below.</li>
              <li className="break-words">Set “Allowed HTTP Request Domains” to “Specific Domains” and in “Allowed Domains” type <span className="font-medium">{made.credential.host}</span>, so that n8n sends the key nowhere else. Save.</li>
            </ol>
            <p className="font-medium">Paste this only into the n8n login, never into a step.</p>
          </>
        ) : secret ? (
          <p className="break-words">The Webhook’s signing secret is shown this once. It is not in the file. Paste it only into “secret” in the step “Settings”{made.kind === "webhook" && made.reportsBack ? ", and into the same step of the flow that reports back" : ""}. Its id is <span className="fig break-all">{made.webhook.id}</span>.</p>
        ) : (
          <p className="break-words">Paste the signing secret you got when this Webhook was made into “secret” in the step “Settings”. If you did not keep it, open <Link className="underline" href="/connectors/going-out/webhooks">Webhooks</Link>, choose “Replace secret” on this Webhook, and paste the new one into “secret” in both flows.</p>
        )}
        <p className="flex flex-wrap items-center gap-2">
          {secret && <code className="fig break-all rounded bg-muted px-2 py-1">{secret}</code>}
          {secret && <Button size="sm" variant="outline" className={TAP} onClick={() => copy(secret)}><Copy aria-hidden /> Copy</Button>}
          <Button size="sm" variant="outline" className={TAP} onClick={() => save(made.file, made.text, "application/json")}><Download aria-hidden /> Download again</Button>
        </p>
        {made.todo.length ? (
          <>
            <p className="font-medium">Still to do in n8n:</p>
            <ul className="list-disc space-y-1 pl-5">{made.todo.map((t, i) => <li key={i} className="break-words">{t.node ? <><span className="font-medium">{t.node}:</span> </> : null}{t.text}</li>)}</ul>
          </>
        ) : <p>Nothing else is left to fill in.</p>}
        <p>Then run it once in n8n, and switch it on with “Publish” (older versions have an “Active” switch).</p>
      </div>
    );
  }
  if (plan.webhook) return (
    <div className="w-full space-y-2 rounded-md border border-border p-3 text-sm">
      {plan.webhook === "sends" ? (
        <label className="block space-y-1">
          <span className="block">Your n8n’s address</span>
          <Input className={`${FIELD} ${TAP}`} type="url" value={n8nAddress} onChange={(e) => setAddress(e.target.value)} placeholder="https://n8n.example.com" />
          <span className="block break-words text-xs text-muted-foreground">{plan.n8nAddress ? "Filled in: the Automation that comes with this Ziffr. Change it only if the flow runs in another n8n." : "Where Ziffr can reach your n8n, starting with https://."}</span>
        </label>
      ) : plan.webhooks.length === 0 ? <p>This flow reports back through the Webhook of the flow that brings the Tasks. Connect that one first.</p> : (
        <label className="block space-y-1">
          <span className="block">Webhook of the flow that brings the Tasks</span>
          <NativeSelect className={FIELD} value={webhookId} onChange={(e) => setWebhook(e.target.value)}>
            <NativeSelectOption value="" disabled>Choose a Webhook</NativeSelectOption>
            {plan.webhooks.map((w) => <NativeSelectOption key={w.id} value={w.id}>{w.name} (made {new Date(w.createdAt).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}{w.enabled ? "" : ", switched off"})</NativeSelectOption>)}
          </NativeSelect>
        </label>
      )}
      <Button className={TAP} disabled={pending || !(plan.webhook === "sends" ? n8nAddress : webhookId)} onClick={make}>{plan.webhook === "sends" ? "Make the Webhook" : "Fill in the flow"}</Button>
    </div>
  );
  return (
    <div className="w-full space-y-2 rounded-md border border-border p-3 text-sm">
      {plan.metrics.length === 0 ? <p>There is no Metric you can send values into yet. Add one first, then come back.</p> : (
        <>
          {plan.slots.map((slot) => (
            <label key={slot} className="block space-y-1">
              <span className="block">{plan.slots.length === 1 ? "Metric the flow records into" : `Metric for ${/^[\w .-]{1,40}$/.test(slot) ? `“${slot}”` : "a field in the flow"}`}</span>
              <NativeSelect className={FIELD} value={String(metrics[slot] || "")} onChange={(e) => setMetrics({ ...metrics, [slot]: Number(e.target.value) })}>
                <NativeSelectOption value="" disabled>Choose a Metric</NativeSelectOption>
                {/* Where a Metric comes from is said by its group, not after its name, which a phone would cut off. */}
                {([["From this Starter Kit", plan.metrics.filter((m) => m.fromKit)], ["Your other Metrics", plan.metrics.filter((m) => !m.fromKit)]] as const).map(([label, group]) => group.length ? (
                  <NativeSelectOptGroup key={label} label={label}>
                    {group.map((m) => <NativeSelectOption key={m.id} value={String(m.id)}>{m.name}</NativeSelectOption>)}
                  </NativeSelectOptGroup>
                ) : null)}
              </NativeSelect>
              {plan.metrics.filter((m) => m.id === metrics[slot] && m.fromKit).map((m) => <span key={m.id} className="block text-xs text-muted-foreground">{m.isNew ? "From this Starter Kit. It is added when you connect." : "From this Starter Kit."}</span>)}
            </label>
          ))}
          <label className="block space-y-1">
            <span className="block">Name of the new Feed</span>
            <Input className={`${FIELD} ${TAP}`} value={feedName} onChange={(e) => setFeedName(e.target.value)} maxLength={120} placeholder="Such as the system the values come from" />
          </label>
          <Button className={TAP} disabled={pending || plan.slots.some((s) => !metrics[s])} onClick={make}>Make the Feed and key</Button>
        </>
      )}
    </div>
  );
}
