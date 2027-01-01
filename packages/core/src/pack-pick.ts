// Picking single Metrics from an installed Pack, on New metric (spec 0072, ticket 1568; GLOSSARY: Pack, Metric Catalog,
// Derived Metric, Total, Repeat). The picked entries become Metrics, with what a calculated one needs, and nothing else
// is made: no dashboard, deck, Workflow, Submitter, Feed, Share or message. No set-up is recorded, so the Pack can
// still be set up as a whole. Entries made once for each line of a Repeat are left to the Pack's set-up.
// An entry a Metric was already made from says so, and is made a second time only when the pick names it as confirmed
// (ticket 1579).
// Security: the same people as setting up (Owners and Admins, never through a key, never in the demo), only an install
// of their own Workspace, and the same checks, the Workspace Limit included, before anything is made. Only keys are
// taken from the browser; what is made comes from the stored entries. "Already made" counts only Metrics the person
// sees, in the list and in the refusal alike, so neither tells of any other; of those only name and slug leave here.
import { visibleMetricIds } from "./access";
import { db } from "./db";
import type { Actor } from "./actor";
import { audit } from "./audit-log";
import { formulaInputs } from "./formula";
import { buildSetup, placeMaps } from "./pack-setup-build";
import { assertSetsUp, installedForSetup, type InstalledForSetup } from "./pack-setup-install";
import { entryInputs } from "./pack-setup-totals";
import { makeMetrics, SETUP_STEP_METRICS, stoppedWords, targetsToSet, type PackSetupResult, type Progress } from "./pack-setup";
import type { Metric } from "./types";
import { getMetrics } from "./workspace-data";

/** The most Metrics one pick makes, what a calculated one needs included, so that no request takes long. */
export const PICK_METRICS_MAX = SETUP_STEP_METRICS;

/** An entry as it is offered to pick. `needs` are the keys of the entries made with it, since it is calculated from
 * them. `onePer` names the Repeat when it, or something it needs, is made once for each line: not picked here. `made`
 * are the Metrics the person sees that were already made from it. */
export type PickEntry = { key: string; name: string; period: string; unit: string; needs: string[]; onePer: string | null; made: MadeMetric[] };
/** A Metric as a pick names it. */
export type MadeMetric = { slug: string; name: string };
/** An installed Pack with the entries of its Metric Catalog. */
export type PickPack = { installId: number; name: string; entries: PickEntry[] };
/** What a pick made. */
export type PickResult = { metrics: MadeMetric[]; targetsToSet: PackSetupResult["targetsToSet"]; tagsLeftOut: PackSetupResult["tagsLeftOut"]; otherNamesLeftOut: PackSetupResult["otherNamesLeftOut"] };

/** The Metrics made from each catalog entry, by the entry's id: only those of `metrics` the actor sees. */
async function madeFrom(actor: Actor, metrics: Metric[]): Promise<Map<number, MadeMetric[]>> {
  const seen = await visibleMetricIds(actor.workspaceId, actor.personId, metrics);
  const made = new Map<number, MadeMetric[]>();
  for (const m of metrics) {
    if (m.from_catalog_id === null || !seen.has(m.id)) continue;
    const entry = Number(m.from_catalog_id);
    made.set(entry, [...(made.get(entry) ?? []), { slug: m.slug, name: m.name }]);
  }
  return made;
}

/** The entries of one install, as offered. */
function pickEntries(p: InstalledForSetup, made: Map<number, MadeMetric[]>): PickEntry[] {
  const places = placeMaps(p.places, p.workflows);
  return [...p.entries.values()].map((e) => {
    // A Set grows as it is walked, so what an input needs is looked at too.
    const all = new Set([e.pack_key]);
    for (const k of all) {
      const of = p.entries.get(k);
      if (of) for (const i of entryInputs(of, formulaInputs)) all.add(i);
    }
    const per = [...all].map((k) => places.metrics.get(k)?.per).find((x) => x !== undefined);
    return {
      key: e.pack_key, name: e.name, period: e.period, unit: e.unit,
      needs: [...all].filter((k) => k !== e.pack_key && p.entries.has(k)),
      onePer: per === undefined ? null : places.repeats.get(per)?.name ?? per,
      made: made.get(Number(e.id)) ?? [],
    };
  });
}

/** The Workspace's installed Packs that have Metrics, for picking (Owners and Admins). Names, keys, periods and units
 * of their Metric Catalog entries, and the name and slug of what the person sees that was made from each. */
export async function packMetricChoices(actor: Actor): Promise<PickPack[]> {
  assertSetsUp(actor);
  const { data, error } = await db().from("pack_installs").select("id").eq("workspace_id", actor.workspaceId).order("installed_at");
  if (error) throw new Error("The installed Starter Kits could not be read.");
  const installs = await Promise.all((data ?? []).map((r) => installedForSetup(actor, Number(r.id))));
  const withMetrics = installs.filter((p) => p.entries.size > 0);
  if (!withMetrics.length) return [];
  const made = await madeFrom(actor, await getMetrics(actor.workspaceId));
  return withMetrics.map((p) => ({ installId: p.install.id, name: p.install.name, entries: pickEntries(p, made) }));
}

/** Makes the picked entries of an installed Pack as Metrics of the actor's, a calculated one after what it needs.
 * Everything is checked before anything is made. `again` are the keys the person confirmed to make a second time: a
 * pick that would make a second Metric of any other entry is refused. Audited with counts, and each Metric as any
 * other. */
export async function pickPackMetrics(actor: Actor, installId: number, keys: string[], again: string[] = []): Promise<PickResult> {
  assertSetsUp(actor);
  const p = await installedForSetup(actor, Number(installId));
  if (!Array.isArray(keys) || !keys.length) throw new Error("Pick at least one Metric.");
  if (!Array.isArray(again) || again.length > PICK_METRICS_MAX || again.some((k) => typeof k !== "string")) throw new Error("Confirm again what to make a second time.");
  // Nothing but the keys is passed on, so no template, person, Feed or message can come with them.
  const b = await buildSetup(actor, p, { metrics: keys });
  if (b.problems.length) throw new Error(b.problems[0]);
  if (b.metrics.length > PICK_METRICS_MAX) throw new Error(`Pick fewer: at most ${PICK_METRICS_MAX} Metrics are made at once, those a calculated one needs included.`);
  const had = await madeFrom(actor, b.existing);
  const confirmed = new Set(again);
  const unasked = b.metrics.filter((m) => had.has(Number(m.entry.id)) && !confirmed.has(m.entry.pack_key));
  if (unasked.length) throw new Error(`Already made: ${unasked.map((m) => m.name).join(", ")}. Confirm that you want a second one, then make them.`);
  const done: Progress = { workflows: new Map(), metrics: new Map(), dashboards: new Map(), shares: 0, widgets: 0, widgetsKept: 0, planLeftOut: [], totals: 0, messages: 0, tagsLeftOut: [], otherNamesLeftOut: [] };
  try {
    await makeMetrics(actor, b, b.metrics, { made: async () => {} }, done);
  } catch (e) {
    throw done.metrics.size ? stoppedWords(e, done, 0) : e;
  }
  await audit(actor, { kind: "pack.set_up", object: { type: "pack", id: p.install.id, name: p.install.name }, details: { version: p.install.version, metrics: done.metrics.size, dashboard: false, workflow: false, picked: true } });
  const made = [...done.metrics.values()];
  return { metrics: made.map(({ slug, name }) => ({ slug, name })), targetsToSet: targetsToSet(p.entries.values(), made), tagsLeftOut: done.tagsLeftOut, otherNamesLeftOut: done.otherNamesLeftOut };
}
