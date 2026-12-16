"use client";
// How a value gets into a Metric, said in one short summary on its Settings tab (GLOSSARY: Submitter, Feed, Workflow):
// who sends, what happens to the value, and a link to the Workflows page with this Metric's Workflow open, or to make one.
// It takes names the page already shows this person, never tokens or form codes. The controls below change each part.
import { Route } from "lucide-react";
import { PhoneAwareLink } from "@/components/phone-menu";
import type { Profile } from "@ziffr/core/types";

/** "Anna", "Anna and Ben", "Anna, Ben and Cy". */
function list(names: string[]): string {
  return names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** The summary; a computed Metric takes no values, so it says nothing. */
export function ValuesFlow({ computed, tokens, people: byId, workflows, workflowId }: { /** A computed Metric takes no values, so there is no route to describe. */ computed: boolean; tokens: { submitter_id: string; feed: boolean; stands_in_for?: string | null }[]; people: Record<string, Profile>; workflows: { id: number; name: string }[]; workflowId: number | null; metricName?: string }) {
  if (computed) return null;
  const own = tokens.filter((t) => !t.stands_in_for);
  const people = own.filter((t) => !t.feed && byId[t.submitter_id]).map((t) => byId[t.submitter_id].name.split(" ")[0]);
  const feeds = own.filter((t) => t.feed).map((t) => byId[t.submitter_id]?.name ?? "a Feed");
  const workflow = workflows.find((w) => w.id === workflowId) ?? null;
  const senders = [...people, ...feeds.map((f) => `the Feed ${f}`)];
  return (
    <section aria-label="How a value gets in" className="py-1">
      <h2 className="mb-2 flex items-center gap-2 text-base font-semibold"><Route aria-hidden className="size-4" /> How a value gets in</h2>
      <p className="text-sm">
        {senders.length ? <>{list(senders)} {senders.length > 1 ? "send" : "sends"} the values. </> : <span className="text-muted-foreground">Nobody sends values yet. </span>}
        {workflow ? <>Then <span className="font-medium">{workflow.name}</span> takes them from there. </> : <>They are published as they come. </>}
        {workflow
          ? <PhoneAwareLink href={`/workflows?id=${workflow.id}`} className="underline max-md:inline-flex max-md:min-h-11 max-md:items-center">Open this Workflow</PhoneAwareLink>
          : <PhoneAwareLink href="/workflows" className="underline max-md:inline-flex max-md:min-h-11 max-md:items-center">Create a Workflow</PhoneAwareLink>}
      </p>
      {!workflow && <p className="mt-1 text-xs text-muted-foreground">A Workflow asks people on a schedule, reminds them and can have a value approved. Once you have made one, choose it below.</p>}
    </section>
  );
}
