// Connecting a Metric to where its numbers come from (spec 0150; GLOSSARY: Metric, Submitter, Feed): what the last step
// of New metric, and "Connect it" on the Metric's page, may offer this person for this one Metric.
// Visibility: answered only for a person who may send its values from a file (a Submitter) or set its Feeds (its owner or
// an Editor); everyone else, a key and the demo get null, the same as for a Metric that is not there. It names only this
// Metric and the Workspace's Feeds that feedChoices already gives the person; no value, person or key.
import { Forbidden, type Actor } from "./actor";
import { db } from "./db";
import { feedChoices } from "./feeds";
import { editableMetric } from "./metrics";
import { isPracticeOrShowcase } from "./practice";
import { listSpreadsheetMetrics, type SpreadsheetMetric } from "./spreadsheet-sources";
import { DEMO_WORKSPACE_ID } from "./team";
import type { PlaceMetric } from "./spreadsheet-source";
import type { Metric, Period } from "./types";

/** What this person may do to get numbers into one Metric. */
export type MetricConnection = {
  id: number;
  slug: string;
  name: string;
  connectWay: "spreadsheet" | "system" | null;
  /** It has a value. */
  arrived: boolean;
  /** Set when the person may send its values from a file. */
  file: SpreadsheetMetric | null;
  /** They may add a Feed to it (its owner or an Editor, outside Practice and Showcase Workspaces). */
  maySetFeeds: boolean;
  /** They may make Feeds and Feed Keys (Owners and Admins, outside Practice and Showcase Workspaces). */
  mayMakeFeeds: boolean;
  /** This Workspace takes no Feed Keys (Practice and Showcase). */
  noFeeds: boolean;
  /** The Feeds that submit to it. */
  feeds: { id: string; name: string }[];
  /** The Feeds they may add to it. */
  choices: { id: string; name: string }[];
};

/** What the person may connect for a Metric, or null: unknown, not theirs to connect, takes no typed values, archived, or the demo. */
export async function metricConnection(actor: Actor, metricId: number): Promise<MetricConnection | null> {
  if (actor.key || actor.viaKey || !actor.personId || actor.workspaceId === DEMO_WORKSPACE_ID || !Number.isSafeInteger(metricId)) return null;
  const [file, editable, closed] = await Promise.all([
    listSpreadsheetMetrics(actor).then((all) => all.find((m) => m.id === metricId) ?? null),
    editableMetric(actor, metricId).then((m) => m as unknown as Metric, (e: unknown) => {
      if (e instanceof Forbidden) return null;
      throw e;
    }),
    isPracticeOrShowcase(actor.workspaceId),
  ]);
  const maySetFeeds = Boolean(editable) && !closed;
  if (!file && !maySetFeeds) return null;
  const { data: m } = await db().from("metrics").select("slug, kind, formula, archived_at, connect_way").eq("id", metricId).eq("workspace_id", actor.workspaceId).maybeSingle();
  // A Rating is checked in, a calculated Metric or total takes no values.
  if (!m || m.kind === "rating" || m.formula || m.archived_at) return null;
  const [{ count }, { data: tokens }, choices] = await Promise.all([
    db().from("observations").select("metric_id", { count: "exact", head: true }).eq("metric_id", metricId),
    db().from("tokens").select("submitter_id").eq("metric_id", metricId).eq("workspace_id", actor.workspaceId).is("stands_in_for", null),
    maySetFeeds ? feedChoices(actor) : Promise.resolve([]),
  ]);
  const linked = new Set((tokens ?? []).map((t) => t.submitter_id as string));
  return {
    id: metricId,
    slug: String(m.slug),
    name: file?.name ?? String((editable as Metric).name),
    connectWay: (m.connect_way as MetricConnection["connectWay"]) ?? null,
    arrived: (count ?? 0) > 0,
    file,
    maySetFeeds,
    mayMakeFeeds: !closed && (actor.role === "owner" || actor.role === "admin"),
    noFeeds: closed,
    feeds: choices.filter((f) => linked.has(f.id)),
    choices,
  };
}
