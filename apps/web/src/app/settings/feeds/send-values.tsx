"use client";
// Send values with a Feed (GLOSSARY: Feed, Feed Key, Automation Template): the third step of setting up a Feed, shown when a
// Feed was just made and in the Feed's Slide-over. A Metric the Feed submits to, the language, and the code to copy. All text
// comes from lib/connect-examples (pure). Security: Owners and Admins only, never in the demo (the Feeds page decides); this
// part holds no key and sends nothing; the code carries a placeholder with the key's name, never the key's value.
import type { MakeTemplateInfo } from "@ziffr/core/make-blueprint";
import type { SendableMetric } from "@ziffr/core/send-values-options";
import { useMemo, useState } from "react";
import { Workflow } from "lucide-react";
import { Button } from "@/components/ui/button";
import { examplesFor, endpointOf, automationEndpointOf } from "@/lib/connect-examples";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { CopyButton } from "@/components/copy-button";
import { TemplatesPanel, type TemplateInfo } from "@/app/connectors/send/templates-panel";

const ANSWERS: [string, string][] = [
  ["200 / 201", "Taken. A Feed answers 200 with one result per item (look at each: recorded, awaiting_approval, locked or refused with a code); a person's key answers 201 for one value."],
  ["400", "The request is wrong: not JSON, a value that is not a number, a slug or a period that is not one. Nothing was recorded, and the message names the field."],
  ["401 / 403", "No key, a wrong, ended or revoked key (401); the wrong kind of key for this address (403)."],
  ["409", "The same Idempotency-Key was used with another body, or its first call is still running."],
  ["422 / refused", "The Metric's rules refused the value: a second value for a period it rejects, a period that is not a period's first day or is in the future, a locked period."],
  ["429", "Too many values or calls. Retry-After says in how many seconds to try again."],
];

/** What the Feeds page hands down for the code to copy: this Installation's addresses, the Metrics that take values from a
 * program (only ones this person sees), and what the Templates panel needs. */
export type SendSetup = { address: string; automationAddress: string; metrics: SendableMetric[]; templates: TemplateInfo[]; makeTemplates: MakeTemplateInfo[] };

/** The Metric picker and the code for one Feed. `metricIds` are the Metrics the Feed submits to; `keyName` is the name (never
 * the value) of the key the placeholder names. */
export function SendValues({ setup, feeds, feedId, metricIds, keyName, templatesOpen, onTemplatesOpenChange }: { setup: SendSetup; feeds: { id: string; name: string; metricCount?: number; hasKey?: boolean }[]; feedId: string; metricIds: number[]; keyName?: string; templatesOpen: boolean; onTemplatesOpenChange: (open: boolean) => void }) {
  const { address, automationAddress, metrics, templates, makeTemplates } = setup;
  const list = metrics.filter((m) => metricIds.includes(m.id));
  const [picked, setPicked] = useState("");
  const slug = list.some((m) => m.slug === picked) ? picked : (list[0]?.slug ?? "");
  const [which, setWhich] = useState("curl");
  const examples = useMemo(() => examplesFor({ address, automationAddress, route: "feed", slug, keyName }), [address, automationAddress, slug, keyName]);
  const shown = examples.find((e) => e.id === which) ?? examples[0];
  const inside = shown.id === "n8n" ? automationEndpointOf({ address, automationAddress, route: "feed", slug }) : null;
  const current = list.find((m) => m.slug === slug);
  return (
    <div className="min-w-0 space-y-3 text-sm">
      <p className="text-muted-foreground">Pick a Metric and a language, copy the code, run it from your system.</p>
      {list.length === 0 ? (
        <p className="rounded-[var(--radius-control)] bg-muted p-3 text-muted-foreground">This Feed submits to no Metric yet that takes values: choose the Feed under a Metric’s Settings.</p>
      ) : (
        <label className="grid gap-1"><span className="text-xs font-medium">Metric</span>
          <NativeSelect value={slug} onChange={(e) => setPicked(e.target.value)} aria-label="Metric" className="w-full">
            {list.map((m) => <NativeSelectOption key={m.slug} value={m.slug}>{m.name}</NativeSelectOption>)}
          </NativeSelect>
        </label>
      )}
      <div role="tablist" aria-label="Language" className="flex flex-wrap items-center gap-1">
        {examples.map((e) => <Button key={e.id} role="tab" aria-selected={e.id === shown.id} size="sm" variant={e.id === shown.id ? "default" : "outline"} className="max-md:h-11" onClick={() => setWhich(e.id)}>{e.label}</Button>)}
        <Button size="sm" variant="outline" className="ml-auto max-md:h-11" onClick={() => onTemplatesOpenChange(true)}><Workflow aria-hidden /> Templates</Button>
      </div>
      <div className="relative min-w-0">
        <pre className="overflow-x-auto rounded-[var(--radius-control)] bg-muted p-3 text-xs leading-relaxed" tabIndex={0}><code>{shown.text}</code></pre>
        <CopyButton text={shown.text} what="the code" className="absolute right-2 top-2 max-sm:static max-sm:mt-2 max-md:h-11" />
      </div>
      <p className="text-xs text-muted-foreground">
        {inside
          ? <>In the Automation that came with this Ziffr, use <code className="fig break-all">{inside}</code>. In a tool that runs elsewhere, such as Zapier, use <code className="fig break-all">{endpointOf(address, "feed", slug)}</code>.</>
          : <>This Ziffr&rsquo;s address: <code className="fig break-all">{endpointOf(address, "feed", slug)}</code>.</>}{" "}
        Replace the placeholder after <code>Bearer</code> with the key{keyName ? <> <strong className="[overflow-wrap:anywhere]">{keyName}</strong></> : ""}, kept in a secret store.
      </p>
      <details className="text-sm">
        <summary className="cursor-pointer font-medium">More</summary>
        <p className="mt-2 text-xs text-muted-foreground">
          A Feed Key sends for a system: up to 500 values in one call, for the Metrics its Feed submits to.{" "}
          Leave out <code>period</code> for the current period, or send a period&rsquo;s first day (<code>2026-10-01</code>) for an earlier one. The <code>Idempotency-Key</code> makes a retry safe: the same key with the same body records nothing twice.
        </p>
        <p className="mt-3 font-medium">What the answers mean</p>
        <dl className="mt-2 grid gap-x-4 gap-y-2 sm:grid-cols-[8rem_1fr]">
          {ANSWERS.map(([code, words]) => (<div key={code} className="contents"><dt className="font-mono text-xs">{code}</dt><dd className="text-muted-foreground">{words}</dd></div>))}
        </dl>
        <p className="mt-2 text-xs text-muted-foreground">Every code and what to do about it: the Feeds guide, &ldquo;When something goes wrong&rdquo;.</p>
      </details>
      <TemplatesPanel open={templatesOpen} onOpenChange={onTemplatesOpenChange} metrics={metrics} feeds={feeds} templates={templates} makeTemplates={makeTemplates} currentMetricId={current?.id ?? null} defaultFeedId={feedId} />
    </div>
  );
}
