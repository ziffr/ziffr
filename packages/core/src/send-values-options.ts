// The Metrics offered for the code that sends values with a Feed (spec 0043, ticket 8; GLOSSARY: Metric, Feed): the ones that may
// be named in an example of a program sending a value. Visibility is the product: only Owners and Admins, and only Metrics the
// person sees (their own, Shared, through a Group), never a name or slug they have no right to. What a program may really do is
// decided again by the API on every call; this only fills the picker.
import type { Actor } from "./actor";
import type { Period } from "./types";
import { visibleMetricIds } from "./access";
import { getOrdinaryMetrics } from "./workspace-data";

/** A Metric as the picker shows it (the id is for the Automation Template download, which the core checks again). */
export type SendableMetric = { id: number; slug: string; name: string; period: Period };

/** At most this many. */
const SENDABLE_MAX = 2000;

/** The Metrics that take values from the API, for Owners and Admins only. Derived and Archived Metrics take no values and are left out. */
export async function feedSendableMetrics(actor: Actor): Promise<SendableMetric[]> {
  if (actor.role !== "owner" && actor.role !== "admin") return [];
  const metrics = await getOrdinaryMetrics(actor.workspaceId);
  const seen = await visibleMetricIds(actor.workspaceId, actor.personId, metrics);
  return metrics
    .filter((m) => seen.has(m.id) && !m.formula && !m.archived_at && m.sources.includes("api"))
    .slice(0, SENDABLE_MAX)
    .map((m) => ({ id: Number(m.id), slug: String(m.slug), name: String(m.name), period: m.period as Period }));
}
