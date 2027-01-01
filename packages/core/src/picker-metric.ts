// A Metric made from a picker (GLOSSARY: Metric, Slot, Widget, Metric Set): "New Metric" beside a list that has nothing
// to choose. Only a name is asked; the rest is what `createMetric` gives a new Metric. No Submitter is named, so nobody is
// asked for a value until the person says who on the Metric. Rights, limits and the Audit Log are `createMetric`'s.
import { Refused, type Actor } from "./actor";
import { metricSet, MAX_METRIC_SET, saveMetricSet } from "./dashboard-metric-set";
import { editableWidget } from "./dashboards";
import { refuseInDemo } from "./demo";
import { createMetric, type MetricEffects } from "./metrics";
import { holdsRating } from "./rating-widget-kinds";
import { widgetMetricChoice, type WidgetMetricChoice } from "./widget-list-edit";

/** The Metric just made, as a picker lists it. */
export type PickerMetric = { id: number; name: string };

/** Makes a Metric with a name only. Nobody is named as a Submitter, so nobody is sent anything. */
export async function createPickerMetric(actor: Actor, name: string, effects?: MetricEffects): Promise<PickerMetric> {
  const clean = String(name ?? "").trim().slice(0, 120);
  const { id } = await createMetric(actor, { name: clean, submitters: [] }, effects);
  return { id, name: clean };
}

/** The same from a Widget's "Metrics…": the new Metric also joins the Dashboard's Metric Set, which is where that list
 * takes its candidates from. Every refusal comes before the Metric is made. Answers the list as it is then. */
export async function createPickerMetricForWidget(actor: Actor, widgetId: number, name: string, effects?: MetricEffects): Promise<PickerMetric & { choice: WidgetMetricChoice }> {
  refuseInDemo(actor);
  const widget = await editableWidget(actor, widgetId);
  // Refuses a widget that takes no list, or one with numbers this person may not change.
  await widgetMetricChoice(actor, widgetId);
  if (widget.dashboard_id === null || holdsRating(widget.template)) throw new Refused("This widget takes no new Metric.");
  const set = (await metricSet(actor, widget.dashboard_id)).metrics.map((m) => m.id);
  if (set.length >= MAX_METRIC_SET) throw new Refused(`This Dashboard's Metric Set is full (${MAX_METRIC_SET} Metrics). Take one out first.`);
  const made = await createPickerMetric(actor, name, effects);
  await saveMetricSet(actor, widget.dashboard_id, [...set, made.id]);
  return { ...made, choice: await widgetMetricChoice(actor, widgetId) };
}
