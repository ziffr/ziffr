// Picking single Metrics from an installed Pack, on New metric (spec 0072, ticket 1568; GLOSSARY: Pack, Metric Catalog,
// Derived Metric, Total, Repeat). The picked entries become Metrics, with what a calculated one needs, and nothing else
// is made: no dashboard, deck, Workflow, Submitter, Feed, Share or message. No set-up is recorded, so the Pack can
// still be set up as a whole. Entries made once for each line of a Repeat are left to the Pack's set-up.
// Security: the same people as setting up (Owners and Admins, never through a key, never in the demo), only an install
// of their own Workspace, and the same checks, the Workspace Limit included, before anything is made. Only keys are
// taken from the browser; what is made comes from the stored entries.
import { db } from "./db";
import type { Actor } from "./actor";
import { audit } from "./audit-log";
import { formulaInputs } from "./formula";
import { buildSetup, placeMaps } from "./pack-setup-build";
import { assertSetsUp, installedForSetup, type InstalledForSetup } from "./pack-setup-install";
import { entryInputs } from "./pack-setup-totals";
import { makeMetrics, SETUP_STEP_METRICS, stoppedWords, targetsToSet, type PackSetupResult, type Progress } from "./pack-setup";

/** The most Metrics one pick makes, what a calculated one needs included, so that no request takes long. */
export const PICK_METRICS_MAX = SETUP_STEP_METRICS;

/** An entry as it is offered to pick. `needs` are the keys of the entries made with it, since it is calculated from
 * them. `onePer` names the Repeat when it, or something it needs, is made once for each line: not picked here. */
export type PickEntry = { key: string; name: string; period: string; unit: string; needs: string[]; onePer: string | null };
/** An installed Pack with the entries of its Metric Catalog. */
export type PickPack = { installId: number; name: string; entries: PickEntry[] };
/** What a pick made. */
export type PickResult = { metrics: { slug: string; name: string }[]; targetsToSet: PackSetupResult["targetsToSet"]; tagsLeftOut: PackSetupResult["tagsLeftOut"] };

/** The entries of one install, as offered. */
function pickEntries(p: InstalledForSetup): PickEntry[] {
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
    };
  });
}

/** The Workspace's installed Packs that have Metrics, for picking (Owners and Admins). Names, keys, periods and units
 * of their Metric Catalog entries only. */
export async function packMetricChoices(actor: Actor): Promise<PickPack[]> {
  assertSetsUp(actor);
  const { data, error } = await db().from("pack_installs").select("id").eq("workspace_id", actor.workspaceId).order("installed_at");
  if (error) throw new Error("The installed Packs could not be read.");
  const installs = await Promise.all((data ?? []).map((r) => installedForSetup(actor, Number(r.id))));
  return installs.filter((p) => p.entries.size > 0).map((p) => ({ installId: p.install.id, name: p.install.name, entries: pickEntries(p) }));
}

/** Makes the picked entries of an installed Pack as Metrics of the actor's, a calculated one after what it needs.
 * Everything is checked before anything is made. Audited with counts, and each Metric as any other. */
export async function pickPackMetrics(actor: Actor, installId: number, keys: string[]): Promise<PickResult> {
  assertSetsUp(actor);
  const p = await installedForSetup(actor, Number(installId));
  if (!Array.isArray(keys) || !keys.length) throw new Error("Pick at least one Metric.");
  // Nothing but the keys is passed on, so no template, person, Feed or message can come with them.
  const b = await buildSetup(actor, p, { metrics: keys });
  if (b.problems.length) throw new Error(b.problems[0]);
  if (b.metrics.length > PICK_METRICS_MAX) throw new Error(`Pick fewer: at most ${PICK_METRICS_MAX} Metrics are made at once, those a calculated one needs included.`);
  const done: Progress = { workflows: new Map(), metrics: new Map(), dashboards: new Map(), shares: 0, widgets: 0, totals: 0, messages: 0, tagsLeftOut: [] };
  try {
    await makeMetrics(actor, b, b.metrics, { made: async () => {} }, done);
  } catch (e) {
    throw done.metrics.size ? stoppedWords(e, done, 0) : e;
  }
  await audit(actor, { kind: "pack.set_up", object: { type: "pack", id: p.install.id, name: p.install.name }, details: { version: p.install.version, metrics: done.metrics.size, dashboard: false, workflow: false, picked: true } });
  const made = [...done.metrics.values()];
  return { metrics: made.map(({ slug, name }) => ({ slug, name })), targetsToSet: targetsToSet(p.entries.values(), made), tagsLeftOut: done.tagsLeftOut };
}
