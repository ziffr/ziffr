"use server";
// Server actions of Pinned Metrics (GLOSSARY: Pinned Metric, Home): the person's own pins. The core checks the person,
// what they may see and the demo; nothing here decides.
import { revalidatePath } from "next/cache";
import * as pins from "@ziffr/core/pinned-metrics";
import * as keys from "@ziffr/core/home-key-numbers";
import { currentActor } from "@/lib/viewer";
import type { PinView } from "@ziffr/core/pinned-metrics";
import { attempt } from "@/lib/action-result";

const refresh = () => { revalidatePath("/"); revalidatePath("/metrics/[slug]", "page"); };

/** Pins a Metric to the person's own Home. */
export async function pinMetric(metricId: number) {
  return attempt(async () => { await pins.pinMetric(await currentActor(), Number(metricId)); refresh(); });
}

/** Sets how a pinned Metric's card is drawn on the person's own Home; null is Automatic. */
export async function setPinView(metricId: number, view: PinView | null) {
  return attempt(async () => { await keys.setPinView(await currentActor(), Number(metricId), view); refresh(); });
}

/** Takes a Metric off the person's own Home. */
export async function unpinMetric(metricId: number) {
  return attempt(async () => { await pins.unpinMetric(await currentActor(), Number(metricId)); refresh(); });
}
