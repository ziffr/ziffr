// Who may set "Hide from lists" (GLOSSARY: Hidden Metric; spec 0119). Pure, so a screen shows the switch to exactly the
// people the core accepts: the Metric Owner (never a Guest) and the Workspace Owners. `setMetricHidden` decides again.
import type { Actor } from "./actor";

/** Whether this actor may switch (the screens offer it nowhere in the demo, where `inDemo` is true) "Hide from lists" for a Metric with this owner (a person's id). */
export function mayHideMetric(actor: Pick<Actor, "role" | "personId" | "key">, ownerId: string, inDemo = false): boolean {
  return !inDemo && !actor.key && (actor.role === "owner" || (actor.role !== "guest" && ownerId === actor.personId));
}
