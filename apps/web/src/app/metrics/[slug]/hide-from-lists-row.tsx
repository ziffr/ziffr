// The "In lists" row of a Metric's Details (GLOSSARY: Hidden Metric; spec 0119): shown only to the people who may set the
// switch, never in the demo. A server component, so the page stays within its size limit; `setMetricHidden` decides again.
import { mayHideMetric } from "@ziffr/core/hidden-metrics-may";
import type { Actor } from "@ziffr/core/actor";
import { HideFromLists } from "./hide-from-lists";
import { Row } from "./settings-rows";

/** The row with the switch, or nothing for a person who may not set it. */
export function HideFromListsRow({ actor, ownerId, metricId, slug, hidden, demo }: { actor: Actor; ownerId: string; metricId: number; slug: string; hidden: boolean; demo: boolean }) {
  if (!mayHideMetric(actor, ownerId, demo)) return null;
  return <Row k="In lists"><HideFromLists metricId={metricId} slug={slug} hidden={hidden} /></Row>;
}

/** The same switch inside the Edit details dialog, or nothing for a person who may not set it. */
export function HideFromListsInEdit({ actor, ownerId, metricId, slug, hidden, demo }: { actor: Actor; ownerId: string; metricId: number; slug: string; hidden: boolean; demo: boolean }) {
  if (!mayHideMetric(actor, ownerId, demo)) return null;
  return <HideFromLists metricId={metricId} slug={slug} hidden={hidden} />;
}
