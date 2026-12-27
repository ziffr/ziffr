"use client";
// Send values with a Feed (GLOSSARY: Feed, Feed Key, Access Key, Automation Template): the third step of setting up a Feed.
// A Metric and a Feed Key by their names, the language, and the code to copy. All text comes from lib/connect-examples
// (pure). Security: the page holds no key and sends nothing; a key is chosen by the name it was given and the code carries
// a placeholder with that name, never the key's value (shown once when it was made, then unreadable).
import type { MakeTemplateInfo } from "@ziffr/core/make-blueprint";
import { useMemo, useState } from "react";
import Link from "next/link";
import { Workflow } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { examplesFor, endpointOf, automationEndpointOf, type ExampleRoute } from "@/lib/connect-examples";
import { NativeSelect, NativeSelectOptGroup, NativeSelectOption } from "@/components/ui/native-select";
import { CopyButton } from "@/components/copy-button";
import { TemplatesPanel, type TemplateInfo } from "./templates-panel";

const ANSWERS: [string, string][] = [
  ["200 / 201", "Taken. A Feed answers 200 with one result per item (look at each: recorded, awaiting_approval, locked or refused with a code); a person's key answers 201 for one value."],
  ["400", "The request is wrong: not JSON, a value that is not a number, a slug or a period that is not one. Nothing was recorded, and the message names the field."],
  ["401 / 403", "No key, a wrong, ended or revoked key (401); the wrong kind of key for this address (403)."],
  ["409", "The same Idempotency-Key was used with another body, or its first call is still running."],
  ["422 / refused", "The Metric's rules refused the value: a second value for a period it rejects, a period that is not a period's first day or is in the future, a locked period."],
  ["429", "Too many values or calls. Retry-After says in how many seconds to try again."],
];

/** A Metric as the picker shows it; the option's value is its slug. */
type PickMetric = { id: number; slug: string; name: string; period: string };
/** A key as the picker shows it: by the name it was given (its value is never known here). */
export type PickKey = { value: string; name: string; route: ExampleRoute; feedId: string | null; feedName: string | null };

/** The picker and the code. `initialFeedId` (from the Feeds page, step 2) preselects that Feed's newest key. */
export function SendValues({ address, automationAddress, metrics, keys, feeds, templates, makeTemplates, canFeed, demo, initialFeedId }: { address: string; automationAddress: string; metrics: { feed: PickMetric[]; person: PickMetric[] }; keys: PickKey[]; feeds: { id: string; name: string; metricCount?: number }[]; templates: TemplateInfo[]; makeTemplates: MakeTemplateInfo[]; canFeed: boolean; demo: boolean; initialFeedId?: string }) {
  const first = (initialFeedId && keys.find((k) => k.feedId === initialFeedId)?.value) || keys[0]?.value || "";
  const [keyValue, setKeyValue] = useState(first);
  const key = keys.find((k) => k.value === keyValue);
  const route: ExampleRoute = key?.route ?? (canFeed ? "feed" : "person");
  const list = metrics[route];
  const [picked, setPicked] = useState("");
  const slug = list.some((m) => m.slug === picked) ? picked : (list[0]?.slug ?? "");
  const [which, setWhich] = useState("curl");
  const [panel, setPanel] = useState(false);
  const examples = useMemo(() => examplesFor({ address, automationAddress, route, slug, keyName: key?.name }), [address, automationAddress, route, slug, key?.name]);
  const shown = examples.find((e) => e.id === which) ?? examples[0];
  const inside = shown.id === "n8n" ? automationEndpointOf({ address, automationAddress, route, slug }) : null;
  const feedKeys = keys.filter((k) => k.route === "feed");
  const personKeys = keys.filter((k) => k.route === "person");
  const current = list.find((m) => m.slug === slug);
  return (
    <section className="stock space-y-4 rounded-[var(--radius-card)] p-5">
      <div>
        <h2 className="font-medium">Send values with a Feed</h2>
        <p className="mt-1 text-sm text-muted-foreground">Pick a Metric and a Feed Key, copy the code, run it from your system.</p>
      </div>
      <div className="grid gap-3 text-sm sm:grid-cols-2">
        <label className="grid gap-1"><span className="text-xs font-medium">Metric</span>
          <NativeSelect value={slug} onChange={(e) => setPicked(e.target.value)} aria-label="Metric" className="w-full" disabled={list.length === 0}>
            {list.length === 0 && <NativeSelectOption value="">No Metric yet</NativeSelectOption>}
            {list.map((m) => <NativeSelectOption key={m.slug} value={m.slug}>{m.name}</NativeSelectOption>)}
          </NativeSelect>
        </label>
        <label className="grid gap-1"><span className="text-xs font-medium">Key</span>
          <NativeSelect value={keyValue} onChange={(e) => setKeyValue(e.target.value)} aria-label="Key" className="w-full" disabled={keys.length === 0}>
            {keys.length === 0 && <NativeSelectOption value="">No key yet</NativeSelectOption>}
            {feedKeys.length > 0 && <NativeSelectOptGroup label="Feed Keys">{feedKeys.map((k) => <NativeSelectOption key={k.value} value={k.value}>{k.name} ({k.feedName})</NativeSelectOption>)}</NativeSelectOptGroup>}
            {personKeys.length > 0 && <NativeSelectOptGroup label="Your Access Keys">{personKeys.map((k) => <NativeSelectOption key={k.value} value={k.value}>{k.name}</NativeSelectOption>)}</NativeSelectOptGroup>}
          </NativeSelect>
        </label>
      </div>
      {list.length === 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-[var(--radius-control)] bg-muted p-3 text-sm">
          <span className="min-w-0 flex-1 text-muted-foreground">No Metric takes values from a Feed yet.</span>
          <Link href="/metrics/new" className={buttonVariants({ variant: "outline", size: "sm" })}>Make a Metric take a Feed</Link>
        </div>
      )}
      {keys.length === 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-[var(--radius-control)] bg-muted p-3 text-sm">
          <span className="min-w-0 flex-1 text-muted-foreground">{canFeed ? "No key yet." : "You have no key yet."}</span>
          <Link href={canFeed ? "/connectors/coming-in/feeds" : "/settings/keys"} className={buttonVariants({ variant: "outline", size: "sm" })}>{canFeed ? "Make a Feed Key" : "Make an Access Key"}</Link>
        </div>
      )}
      <div role="tablist" aria-label="Language" className="flex flex-wrap items-center gap-1">
        {examples.map((e) => <Button key={e.id} role="tab" aria-selected={e.id === shown.id} size="sm" variant={e.id === shown.id ? "default" : "outline"} className="max-md:h-11" onClick={() => setWhich(e.id)}>{e.label}</Button>)}
        {canFeed && !demo && <Button size="sm" variant="outline" className="ml-auto max-md:h-11" onClick={() => setPanel(true)}><Workflow aria-hidden /> Templates</Button>}
      </div>
      <div className="relative">
        <pre className="overflow-x-auto rounded-[var(--radius-control)] bg-muted p-3 text-xs leading-relaxed" tabIndex={0}><code>{shown.text}</code></pre>
        <CopyButton text={shown.text} what="the code" className="absolute right-2 top-2 max-sm:static max-sm:mt-2 max-md:h-11" />
      </div>
      <p className="text-xs text-muted-foreground">
        {inside
          ? <>In the Automation that came with this Ziffr, use <code className="fig break-all">{inside}</code>. In a tool that runs elsewhere, such as Zapier, use <code className="fig break-all">{endpointOf(address, route, slug)}</code>.</>
          : <>This Ziffr&rsquo;s address: <code className="fig break-all">{endpointOf(address, route, slug)}</code>.</>}{" "}
        Replace the placeholder after <code>Bearer</code> with the key{key ? <> <strong>{key.name}</strong></> : ""}, kept in a secret store{demo ? " (the demo has no keys: nothing sent here is recorded)" : ""}.
      </p>
      <details className="text-sm">
        <summary className="cursor-pointer font-medium">More</summary>
        <p className="mt-2 text-xs text-muted-foreground">
          {route === "feed"
            ? "A Feed Key sends for a system: up to 500 values in one call, for the Metrics its Feed submits to."
            : "An Access Key sends as you, one Metric at a time, with the scope “Submit values”; you must be one of the Metric’s Submitters."}{" "}
          Leave out <code>period</code> for the current period, or send a period&rsquo;s first day (<code>2026-10-01</code>) for an earlier one. The <code>Idempotency-Key</code> makes a retry safe: the same key with the same body records nothing twice.
        </p>
        <p className="mt-3 font-medium">What the answers mean</p>
        <dl className="mt-2 grid gap-x-4 gap-y-2 sm:grid-cols-[8rem_1fr]">
          {ANSWERS.map(([code, words]) => (<div key={code} className="contents"><dt className="font-mono text-xs">{code}</dt><dd className="text-muted-foreground">{words}</dd></div>))}
        </dl>
        <p className="mt-2 text-xs text-muted-foreground">Every code and what to do about it: the Feeds guide, &ldquo;When something goes wrong&rdquo;.</p>
      </details>
      {canFeed && !demo && <TemplatesPanel open={panel} onOpenChange={setPanel} metrics={[...new Map([...metrics.feed, ...metrics.person].map((m) => [m.id, m])).values()]} feeds={feeds} templates={templates} makeTemplates={makeTemplates} currentMetricId={current?.id ?? null} defaultFeedId={key?.feedId ?? null} />}
    </section>
  );
}
