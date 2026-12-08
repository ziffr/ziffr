// GLOSSARY: Source. What Coming in and its pages read, as the former Sources screen did (spec 0095).
// Security: sourcesView(actor) passes only what the person may see: outside the demo their own messages, only their own
// form link codes, and Metric names only for Metrics they see. Nothing is read beyond it.
import { currentActor } from "@/lib/viewer";
import { sourcesView } from "@ziffr/core/page-data";
import type { IntakeEntry, Prompt } from "@ziffr/core/types";

const REPLY = ["slack", "mail", "teams", "telegram", "whatsapp"];

/** The person's view of what comes in. */
export async function comingIn() {
  const actor = await currentActor();
  const { prompts, log, tokens, metrics } = await sourcesView(actor);
  const metricNames: Record<number, string> = Object.fromEntries(metrics.map((m) => [m.id, m.name]));
  const by = (s: string) => ({
    prompts: ((prompts ?? []) as Prompt[]).filter((p) => p.source === s),
    log: ((log ?? []) as IntakeEntry[]).filter((l) => l.source === s),
  });
  return {
    actor,
    metricNames,
    by,
    replies: metrics.filter((m) => m.sources.some((s) => REPLY.includes(s))),
    // Token codes open submission forms: the core passes only the viewer's own, also in the demo.
    forms: tokens.filter((t) => metrics.find((m) => m.id === t.metric_id)?.sources.includes("web_form")),
    log: (log ?? []) as IntakeEntry[],
  };
}
