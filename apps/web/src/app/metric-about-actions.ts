"use server";
// The words behind the ⓘ of a Metric being picked (GLOSSARY: Metric, Preview), as a thin call: the core checks that the
// signed-in person sees the Metric and returns only the names they may be shown.
import { currentActor } from "@/lib/viewer";
import { metricAbout, type MetricAbout } from "@ziffr/core/metric-about";

/** Who owns a Metric and where its values come from; null when it is not the person's to see. */
export async function metricAboutAction(metricId: number): Promise<MetricAbout | null> {
  return metricAbout(await currentActor(), metricId);
}
