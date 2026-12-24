// Promotion (spec 0136): the preview of promoting from the actor's Workspace into another. Every movable part as New,
// Changed, Same or Changed in both, with proposed pairs, what a selection pulls in, what is no longer in the source,
// what could break numbers, and a token by which applying refuses if either side changed. It changes nothing.
//
// What leaves this module: row ids and names of parts the person may see in the Workspace they are in, and the words of
// their definitions. Hidden parts are only counted. Shared identities never leave the server.
import { createHash } from "node:crypto";
import { Refused, type Actor } from "@ziffr/core/actor";
import { db } from "@ziffr/core/db";
import { paced, promotionEnds, type Ends, type Reading } from "./access";
import { readBases, writeBases, type Bases } from "./bases";
import { heldValues, metricRisks, type BreakingChange } from "./breaking";
import { compare, type FieldChange, type PromotionStatus } from "./compare";
import { byId, idKey, readSide, refOf, type Part, type Side } from "./definitions";
import { PROMOTION_KINDS, type PartRef, type PromotionKind } from "./kinds";
import { canonical, REF } from "./refs";

/** One part of the source as the preview shows it. Ids are row ids: sourceId in the source, targetId in the target. */
export type PreviewPart = {
  kind: PromotionKind;
  sourceId: string;
  targetId: string | null;
  name: string;
  status: PromotionStatus;
  changes: FieldChange[];
  /** The parts this one needs, directly; ticking it ticks them. */
  needs: PartRef[];
  /** Whether it is taken: all parts when nothing was ticked, else the ticked ones and what they need. */
  selected: boolean;
  /** The names of the selected parts that pull it in, where it was not ticked itself. */
  requiredBy: string[];
  breaking: BreakingChange[];
  /** Why it, or a change to it, is refused. */
  refusals: string[];
  /** The same two when the source is also taken for what changed here; absent where there is nothing more to take. */
  takingSource?: { breaking: BreakingChange[]; refusals: string[] };
  /** What to know before applying: Offered Metrics without an Offer, Connections and Feeds the target lacks. */
  warnings: string[];
};

/** The result of comparing two Workspaces. */
export type PromotionPreview = {
  source: { id: string; name: string };
  target: { id: string; name: string };
  parts: PreviewPart[];
  /** Same kind and name, not paired yet. A person confirms one (confirmPair); Ziffr never pairs on its own. */
  proposedPairs: { kind: PromotionKind; sourceId: string; targetId: string; name: string }[];
  /** Parts of the target that are paired with none, to pick another pair from. */
  unpaired: { kind: PromotionKind; targetId: string; name: string }[];
  /** Promoted before, now gone or archived in the source. Nothing is ticked. */
  noLongerInSource: { kind: PromotionKind; targetId: string; name: string }[];
  /** Parts the person may not see, on each side. */
  hidden: { source: number; target: number };
  /** Workspace settings that differ and change what numbers mean. */
  settings: { setting: string; label: string; source: unknown; target: unknown }[];
  /** Applying gives it back; it no longer matches once either side changed. */
  token: string;
};

const SETTINGS: [string, string][] = [
  ["year_start_month", "Fiscal Year start"], ["week_start", "First day of the week"], ["time_zone", "Time zone"],
  ["currency", "Currency"], ["attainment_method", "Attainment method"], ["number_style", "Number style"],
];

async function settingsOf(ends: Ends): Promise<PromotionPreview["settings"]> {
  const { data } = await db().from("workspaces").select(`id, ${SETTINGS.map(([k]) => k).join(", ")}`).in("id", [ends.source.workspaceId, ends.target.workspaceId]).throwOnError();
  const rows = (data ?? []) as unknown as Record<string, unknown>[];
  const source = rows.find((r) => r.id === ends.source.workspaceId)!;
  const target = rows.find((r) => r.id === ends.target.workspaceId)!;
  return SETTINGS.filter(([k]) => canonical(source[k]) !== canonical(target[k])).map(([setting, label]) => ({ setting, label, source: source[setting], target: target[setting] }));
}

/** Offered Metrics a part reads for which the target has no live Offer of its own. Names are those the person is served
 * in the source; no other Workspace's Metrics are read here. */
async function offerWarnings(ends: Ends, parts: Part[], names: ReadonlyMap<string, string>): Promise<(part: Part) => string[]> {
  const ids = [...new Set(parts.flatMap((p) => [...p.offered.keys()]))];
  if (!ids.length) return () => [];
  const offers = (await db().from("offers").select("metric_id, allow_calculations").in("metric_id", ids)
    .eq("target_workspace_id", ends.target.workspaceId).is("withdrawn_at", null).throwOnError()).data ?? [];
  return (part) => [...part.offered].flatMap(([id, inFormula]) => {
    const mine = offers.find((o) => Number(o.metric_id) === id);
    const name = names.get(`${REF}offered:${id}`) ?? "an Offered Metric";
    if (!mine) return [`It shows ${name}, which this Workspace has no Offer of. It needs its own Offer.`];
    return inFormula && !mine.allow_calculations ? [`It calculates with ${name}, but this Workspace's Offer does not allow calculations.`] : [];
  });
}

const CHANNELS = { slack: ["slack_installations", "Slack"], teams: ["teams_connections", "Teams"], whatsapp: ["whatsapp_connections", "WhatsApp"] } as const;

/** Sources of a Metric that stay off in the target, which lacks the Connection or Feed. */
async function sourceWarnings(ends: Ends): Promise<{ warn: (part: Part, existing: Part | undefined) => string[]; reachable: (part: Part, existing: Part) => Part }> {
  const connected = new Set<string>();
  for (const [source, [table]] of Object.entries(CHANNELS)) {
    const found = await db().from(table).select("workspace_id").eq("workspace_id", ends.target.workspaceId).throwOnError();
    if (found.data?.length) connected.add(source);
  }
  const feeds = (await db().from("feeds").select("person_id").eq("workspace_id", ends.source.workspaceId).is("deleted_at", null).throwOnError()).data ?? [];
  const tokens = feeds.length
    ? (await db().from("tokens").select("metric_id").eq("workspace_id", ends.source.workspaceId).in("submitter_id", feeds.map((f) => f.person_id)).throwOnError()).data ?? []
    : [];
  const fed = new Set(tokens.map((t) => String(t.metric_id)));
  // A channel the target cannot have is no difference: it is said as a warning, not shown as "Changed" for ever.
  const reachable = (part: Part, existing: Part): Part => {
    const wanted = part.fields.sources as string[] | undefined;
    const had = (existing.fields.sources as string[] | undefined) ?? [];
    if (!wanted) return part;
    return { ...part, fields: { ...part.fields, sources: wanted.filter((s) => !(s in CHANNELS) || connected.has(s) || had.includes(s)) } };
  };
  const warn = (part: Part, existing: Part | undefined): string[] => {
    if (part.kind !== "metric") return [];
    const off = (part.metric?.sources ?? []).flatMap((s) => (s in CHANNELS && !connected.has(s) ? [`${CHANNELS[s as keyof typeof CHANNELS][1]} stays off: this Workspace has no such Connection.`] : []));
    return fed.has(part.id) && !existing ? [...off, "A Feed sends its values in the source. This Workspace needs a Feed of its own."] : off;
  };
  return { warn, reachable };
}

/** The selected references and everything they need, with who needs what. */
function closure(source: Side, selection: string[] | null): { selected: Set<string>; requiredBy: Map<string, Set<string>> } {
  const requiredBy = new Map<string, Set<string>>();
  if (!selection) return { selected: new Set(source.parts.keys()), requiredBy };
  const ticked = new Set(selection);
  const selected = new Set(selection);
  const queue = [...selection];
  while (queue.length) {
    const part = source.parts.get(queue.shift()!)!;
    for (const need of part.needs) {
      if (!source.parts.get(need)?.seen) continue;
      if (!ticked.has(need)) requiredBy.set(need, (requiredBy.get(need) ?? new Set<string>()).add(part.name));
      if (!selected.has(need)) { selected.add(need); queue.push(need); }
    }
  }
  return { selected, requiredBy };
}

const covers = (side: Side, part: Part): boolean => part.covers || [...part.needs].some((r) => side.parts.get(r)?.seen === false);

/** The references of the parts a browser named by kind and id. */
function chosen(source: Side, ticked: unknown): string[] | null {
  if (ticked === undefined || ticked === null) return null;
  if (!Array.isArray(ticked) || ticked.length > 5000) throw new Refused("Say which parts to promote.");
  const index = byId(source);
  return [...new Set(ticked.map((t) => {
    const want = (typeof t === "object" && t !== null ? t : {}) as { kind?: unknown; id?: unknown };
    const found = typeof want.id === "string" ? index.get(idKey(want.kind, want.id)) : undefined;
    if (!found || !found[1].seen || found[1].archived) throw new Refused("A ticked part is not there any more.");
    return found[0];
  }))];
}

function fingerprint(source: Side, target: Side, bases: Bases, rest: unknown): string {
  const side = (s: Side) => [...s.parts].map(([ref, p]) => [ref, p.id, p.archived, p.seen, bases.hash(p.fields)]).sort((a, b) => String(a[0]).localeCompare(String(b[0])));
  return createHash("sha256").update(canonical([side(source), side(target), [...bases.last].sort(([a], [b]) => a.localeCompare(b)), rest])).digest("hex");
}

const baseKey = (ref: string) => ref.slice(REF.length);

/** Compares the actor's Workspace with the target. `parts`, when given, are the ticked ones, by their ids in the source. */
export async function previewPromotion(actor: Actor, input: { targetWorkspaceId: string; parts?: PartRef[] }): Promise<PromotionPreview> {
  return paced(actor, async () => (await comparison(actor, input)).view);
}

/** A preview, the two Workspaces it read, and per source reference the definition's fields that differ. */
export type Comparison = { view: PromotionPreview; ends: Ends; source: Side; target: Side; differs: Map<string, { key: string; defaultTake: boolean }[]> };

/** The preview with what it was made from, for applying (not exported from the package): the same reading gives the
 * token and the definitions that are written. */
export async function comparison(actor: Actor, input: { targetWorkspaceId: string; parts?: PartRef[] }, opts: Reading = {}): Promise<Comparison> {
  const ends = await promotionEnds(actor, input.targetWorkspaceId, opts);
  const [source, target, bases, settings] = await Promise.all([readSide(ends.source), readSide(ends.target), readBases(ends.source.workspaceId, ends.target.workspaceId), settingsOf(ends)]);
  const { selected, requiredBy } = closure(source, chosen(source, input.parts));
  const [offers, channels] = await Promise.all([offerWarnings(ends, [...source.parts.values()].filter((p) => p.seen && !covers(source, p)), source.names), sourceWarnings(ends)]);
  const names = { was: new Map([...source.names, ...target.names]), now: new Map([...target.names, ...source.names]) };

  // Counted once for every Metric the source has a counterpart of.
  const held = await heldValues(ends.target, [...source.parts.keys()].flatMap((ref) => {
    const t = target.parts.get(ref);
    return t?.seen && t.metric ? [t.metric] : [];
  }));
  const parts: PreviewPart[] = [];
  const differs: Comparison["differs"] = new Map();
  for (const [ref, part] of source.parts) {
    if (!part.seen || part.archived) continue;
    const existing = target.parts.get(ref);
    // Present in the target but hidden there: it is counted with the hidden ones and never shown as New.
    if (existing && !existing.seen) continue;
    const needs = [...part.needs].flatMap((r) => { const n = source.parts.get(r); return n?.seen ? [{ kind: n.kind, id: n.id }] : []; });
    const shown: PreviewPart = {
      kind: part.kind, sourceId: part.id, targetId: existing?.id ?? null, name: part.name, status: "new", changes: [], needs,
      selected: selected.has(ref), requiredBy: [...(requiredBy.get(ref) ?? [])], breaking: [], refusals: [], warnings: [...offers(part), ...channels.warn(part, existing)],
    };
    if (covers(source, part) || (existing && covers(target, existing))) {
      shown.status = "refused";
      shown.warnings = [];
      shown.refusals = ["It refers to something you may not see, so it is not compared or changed."];
    } else if (existing) {
      const result = compare(channels.reachable(part, existing), existing, bases.last.get(baseKey(ref)), bases.hash, names);
      shown.status = result.status;
      shown.changes = result.changes;
      // Nothing to carry over, so nothing to warn about.
      if (result.status === "same") shown.warnings = [];
      differs.set(ref, result.keys.map((key, i) => ({ key, defaultTake: result.changes[i].defaultTake })));
      if (result.changes.length && existing.locked) shown.refusals = [existing.locked];
      if (part.kind === "metric") {
        const risks = await metricRisks(ends.target, part, existing, result.changes.filter((c) => c.defaultTake), held);
        shown.breaking = risks.breaking;
        if (risks.refusals.length) shown.refusals = risks.refusals;
        if (result.changes.some((c) => !c.defaultTake)) shown.takingSource = await metricRisks(ends.target, part, existing, result.changes, held);
      }
      if (existing.archived) shown.warnings.push("It is archived in this Workspace.");
    }
    parts.push(shown);
  }
  parts.sort((a, b) => PROMOTION_KINDS.indexOf(a.kind) - PROMOTION_KINDS.indexOf(b.kind) || a.name.localeCompare(b.name));

  const unpaired = (side: Side, other: Side) => [...side.parts].filter(([ref, p]) => p.seen && !p.archived && !other.parts.has(ref)).map(([, p]) => p);
  const free = unpaired(target, source);
  const proposedPairs = unpaired(source, target).flatMap((s) =>
    free.filter((t) => t.kind === s.kind && t.name.trim().toLowerCase() === s.name.trim().toLowerCase()).map((t) => ({ kind: s.kind, sourceId: s.id, targetId: t.id, name: s.name })));

  const noLongerInSource = [...target.parts].flatMap(([ref, t]) => {
    const s = source.parts.get(ref);
    return t.seen && !t.archived && bases.last.has(baseKey(ref)) && (!s || s.archived) ? [{ kind: t.kind, targetId: t.id, name: t.name }] : [];
  });

  const hidden = (side: Side) => [...side.parts.values()].filter((p) => !p.seen).length;
  const view: PromotionPreview = {
    source: { id: ends.source.workspaceId, name: ends.names.source },
    target: { id: ends.target.workspaceId, name: ends.names.target },
    parts, proposedPairs, noLongerInSource, settings,
    unpaired: free.map((t) => ({ kind: t.kind, targetId: t.id, name: t.name })),
    hidden: { source: hidden(source), target: hidden(target) },
    token: fingerprint(source, target, bases, [settings, parts.map((p) => [p.breaking, p.refusals, p.warnings, p.takingSource])]),
  };
  return { view, ends, source, target, differs };
}

/** Records the named source parts as now promoted into the target; applying calls it once they are written. It is not
 * exported from the package, and a part the target does not hold, or does not show this person, is not recorded. */
export async function recordPromoted(actor: Actor, input: { targetWorkspaceId: string; parts: PartRef[] }): Promise<void> {
  const ends = await promotionEnds(actor, input.targetWorkspaceId);
  const [source, target] = await Promise.all([readSide(ends.source), readSide(ends.target)]);
  const refs = chosen(source, input.parts) ?? [];
  await writeBases(ends.source.workspaceId, ends.target.workspaceId, refs.map((ref) => source.parts.get(ref)!).filter((p) => !covers(source, p) && target.parts.get(refOf(p.kind, p.lineage))?.seen).map((p) => {
    return { kind: p.kind, lineage: p.lineage, fields: p.fields };
  }));
}
