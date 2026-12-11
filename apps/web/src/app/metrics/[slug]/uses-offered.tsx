// The note on a Metric calculated from offered numbers (GLOSSARY: Offered Metric, Derived Metric; spec 0104 decision 5): which Workspaces offer them.
// Takes only the id and the flag, not the Metric (its formula may name inputs the viewer does not see). Shown to members only (the page asks); it names Workspaces, never a Metric of theirs or a value.
import { calculationSources, usesOfferedWords } from "@ziffr/core/calculated-sources";
import type { Actor } from "@ziffr/core/actor";

/** "Calculated from offered numbers. Uses numbers offered by Alder." Nothing for another Metric, a Guest or the demo. */
export async function UsesOffered({ actor, demo, metricId, calculated }: { actor: Actor; demo: boolean; metricId: number; calculated: boolean }) {
  if (!calculated || actor.role === "guest" || demo) return null;
  const words = usesOfferedWords((await calculationSources(actor, [{ id: metricId, uses_offered_inputs: true }])).get(metricId) ?? []);
  return <p className="mb-3 text-sm text-muted-foreground">{words}</p>;
}
