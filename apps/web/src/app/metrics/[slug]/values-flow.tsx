// The route a value takes into a Metric, drawn as three steps on its Settings tab (GLOSSARY: Submitter, Feed, Workflow):
// who sends it, what checks it, and the Metric it lands in. A summary only; the controls below it change each step.
// It takes names and counts the page already shows this person, never tokens or form codes.
import { ArrowRight, ArrowDown, Route } from "lucide-react";
import { Avatar } from "@/components/avatar";
import type { Profile } from "@ziffr/core/types";

/** One step of the route: a small heading and what is there. */
function Step({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <li className="min-w-0 flex-1 rounded-[var(--radius-card)] border border-border bg-card p-3">
      <p className="mb-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">{title}</p>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm">{children}</div>
    </li>
  );
}

/** The arrow between two steps: down on a phone, across from 640 px. */
function Between() {
  return (
    <li aria-hidden className="flex shrink-0 items-center justify-center text-muted-foreground max-sm:h-5">
      <ArrowDown className="size-4 sm:hidden" /><ArrowRight className="size-4 max-sm:hidden" />
    </li>
  );
}

/** Who sends values, what happens to them, and where they land; works the three steps out of the Tokens the page may show. */
export function ValuesFlow({ computed, tokens, people: byId, workflows, workflowId, metricName }: { /** A computed Metric takes no values, so there is no route to draw. */ computed: boolean; tokens: { submitter_id: string; feed: boolean; stands_in_for?: string | null }[]; people: Record<string, Profile>; workflows: { id: number; name: string }[]; workflowId: number | null; metricName: string }) {
  if (computed) return null;
  const own = tokens.filter((t) => !t.stands_in_for);
  const people = own.filter((t) => !t.feed && byId[t.submitter_id]).map((t) => byId[t.submitter_id]);
  const feeds = own.filter((t) => t.feed).map((t) => byId[t.submitter_id]?.name ?? "Feed");
  const workflowName = workflows.find((w) => w.id === workflowId)?.name ?? null;
  return (
    <section aria-label="The route of a value" className="py-1">
      <h2 className="mb-3 flex items-center gap-2 text-base font-semibold"><Route aria-hidden className="size-4" /> How a value gets in</h2>
      <ol className="flex flex-col gap-1 sm:flex-row sm:items-stretch sm:gap-2">
        <Step title="Sent by">
          {people.map((p) => <span key={p.id} className="inline-flex items-center gap-1.5"><Avatar p={p} size="sm" />{p.name.split(" ")[0]}</span>)}
          {feeds.map((f) => <span key={f} className="rounded-full bg-muted px-2 py-0.5 text-xs">Feed: {f}</span>)}
          {!people.length && !feeds.length && <span className="text-muted-foreground">Nobody yet</span>}
        </Step>
        <Between />
        <Step title="Then">{workflowName ? <span className="font-medium">{workflowName}</span> : <span className="text-muted-foreground">Published as it comes</span>}</Step>
        <Between />
        <Step title="Lands in"><span className="font-medium [overflow-wrap:anywhere]">{metricName}</span></Step>
      </ol>
    </section>
  );
}
