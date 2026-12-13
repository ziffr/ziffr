// The one read behind the Metric setup card (GLOSSARY: Metric): what the person may see, or nothing.
// A read that fails for any reason hides the card instead of failing the whole Metric page; the core still fails closed.
import type { Actor } from "@ziffr/core/actor";
import { Forbidden } from "@ziffr/core/actor";
import { metricSetupFor } from "@ziffr/core/metric-setup";

type Setup = Awaited<ReturnType<typeof metricSetupFor>>;

/** The setup of one Metric, or null when the person may not read it or the read failed (logged once, Metric id only). */
export async function readSetupOrNull(actor: Actor, metricId: number, read: (a: Actor, id: number) => Promise<Setup> = metricSetupFor): Promise<Setup | null> {
  try {
    return await read(actor, metricId);
  } catch (e) {
    if (!(e instanceof Forbidden)) console.error(`Metric setup card: read failed for Metric ${metricId}`, e);
    return null;
  }
}
