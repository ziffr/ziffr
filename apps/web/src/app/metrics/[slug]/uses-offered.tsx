// The note on a Metric calculated from offered numbers (GLOSSARY: Offered Metric, Derived Metric; spec 0104 decision 5): which Workspaces offer them.
// Shown to members only (the page asks); it names Workspaces, never a Metric of theirs or a value.
import { calculationSources, usesOfferedWords } from "@ziffr/core/calculated-sources";
import type { Actor } from "@ziffr/core/actor";
import type { Metric } from "@ziffr/core/types";

/** "Calculated from offered numbers. Uses numbers offered by Alder." Nothing for another Metric, a Guest or the demo. */
export async function UsesOffered({ actor, demo, metric }: { actor: Actor; demo: boolean; metric: Metric }) {
  if (!metric.uses_offered_inputs || actor.role === "guest" || demo) return null;
  const words = usesOfferedWords((await calculationSources(actor, [metric])).get(metric.id) ?? []);
  return <p className="mb-3 text-sm text-muted-foreground">{words}</p>;
}
