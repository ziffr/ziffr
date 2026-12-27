// The mark of made-up values (spec 0136; GLOSSARY: Made-up Value) on a Metric's page, for everyone who sees the Metric.
import type { Actor } from "@ziffr/core/actor";
import { hasMadeUpValues } from "@ziffr/core/held-sending-settings";

/** Says that some of the values shown here are made up; nothing when none are. */
export async function MadeUpNote({ actor, metricId }: { actor: Actor; metricId: number }) {
  if (!(await hasMadeUpValues(actor, metricId))) return null;
  return <p role="note" className="rounded-md border border-dashed px-3 py-2 text-sm">Some of these numbers are made up, to try things out. They are not real.</p>;
}
