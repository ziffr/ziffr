// Promotion (spec 0136): pairing two parts that are the same thing though neither was promoted from the other, and
// undoing a pair. A person confirms each pair; Ziffr never pairs on its own. A pair is a shared identity, which stays
// on the server.
import { refuseInDemo } from "@ziffr/core/demo";
import { db } from "@ziffr/core/db";
import { Forbidden, Refused, type Actor } from "@ziffr/core/actor";
import { paced, promotionEnds, type Ends } from "./access";
import { dropBase } from "./bases";
import { byId, idKey, readSide, refOf, type Part } from "./definitions";
import { KIND_TABLES, PROMOTION_KINDS, type PartRef, type PromotionKind } from "./kinds";

type Pair = { kind: PromotionKind; sourceId: string; targetId: string };
/** The pairs a person confirmed at once. */
type Pairing = { targetWorkspaceId: string; pairs: Pair[] };
/** The most pairs one confirmation takes. */
const MOST_PAIRS = 500;

/** Entries inside a part that keep an identity of their own: a Dashboard's Widgets, a Hierarchy's items and numbers. */
const INSIDE: Partial<Record<PromotionKind, { table: string; parent: string; key: string }[]>> = {
  dashboard: [{ table: "widgets", parent: "dashboard_id", key: "title, template" }],
  hierarchy: [{ table: "hierarchy_items", parent: "hierarchy_id", key: "id, name" }, { table: "hierarchy_numbers", parent: "hierarchy_id", key: "id, name" }],
};

async function setLineage(table: string, workspaceId: string, id: string, lineage: string): Promise<void> {
  await db().from(table).update({ lineage_id: lineage }).eq("id", id).eq("workspace_id", workspaceId).throwOnError();
}

async function usedElsewhere(ends: Ends, table: string, lineage: string): Promise<boolean> {
  const others = await db().from("workspaces").select("id").eq("organisation_id", ends.organisationId).not("id", "in", `(${ends.source.workspaceId},${ends.target.workspaceId})`).throwOnError();
  const ids = (others.data ?? []).map((w) => w.id as string);
  if (!ids.length) return false;
  const found = await db().from(table).select("id").eq("lineage_id", lineage).in("workspace_id", ids).limit(1).throwOnError();
  return Boolean(found.data?.length);
}

function visiblePart(index: Map<string, [string, Part]>, kind: PromotionKind, id: unknown): Part {
  const found = index.get(idKey(kind, id))?.[1];
  if (!found?.seen) throw new Forbidden();
  return found;
}

/** The names by which the entries of a part are matched: those that occur once on each side. */
async function entries(table: string, parent: string, workspaceId: string, partId: string): Promise<Map<string, { id: string; lineage: string }>> {
  const columns = table === "widgets" ? "id, lineage_id, title, template" : "id, lineage_id, name";
  const { data } = await db().from(table).select(columns).eq(parent, partId).eq("workspace_id", workspaceId).throwOnError();
  const { openRows } = await import("@ziffr/core/sealed-columns");
  const open = await openRows(table as "widgets", workspaceId, (data ?? []) as unknown as ({ id: number; lineage_id: string; title?: string; template?: string; name?: string })[]);
  const by = new Map<string, { id: string; lineage: string }[]>();
  for (const r of open) {
    const key = table === "widgets" ? `${r.template} ${r.title}` : String(r.name).toLowerCase();
    by.set(key, [...(by.get(key) ?? []), { id: String(r.id), lineage: r.lineage_id }]);
  }
  return new Map([...by].filter(([, list]) => list.length === 1).map(([k, list]) => [k, list[0]]));
}

/** Gives the entries of a newly paired Dashboard or Hierarchy the identity of their likes, so they compare one by one. */
async function pairInside(ends: Ends, kind: PromotionKind, sourceId: string, targetId: string): Promise<void> {
  for (const { table, parent } of INSIDE[kind] ?? []) {
    const [mine, theirs] = await Promise.all([entries(table, parent, ends.source.workspaceId, sourceId), entries(table, parent, ends.target.workspaceId, targetId)]);
    for (const [key, from] of mine) {
      const to = theirs.get(key);
      // A lineage already in use on the other side keeps its own pair.
      if (to && to.lineage !== from.lineage && ![...theirs.values()].some((t) => t.lineage === from.lineage)) await setLineage(table, ends.target.workspaceId, to.id, from.lineage);
    }
  }
}

function checkInput(input: { kind?: unknown; sourceId?: unknown; targetId?: unknown }, ids: ("sourceId" | "targetId")[]): void {
  if (!(PROMOTION_KINDS as readonly unknown[]).includes(input.kind) || ids.some((k) => typeof input[k] !== "string")) throw new Refused("Name the two parts to pair.");
}

/** Records that parts of the two Workspaces are the same things, after the person confirmed it. All pairs are checked
 * before any is written. */
export async function confirmPair(actor: Actor, input: Pairing): Promise<void> {
  refuseInDemo(actor);
  const pairs: unknown = input.pairs;
  if (!Array.isArray(pairs) || !pairs.length || pairs.length > MOST_PAIRS) throw new Refused("Name the parts to pair.");
  for (const pair of pairs) checkInput((pair ?? {}) as Pair, ["sourceId", "targetId"]);
  await paced(actor, () => pair(actor, input.targetWorkspaceId, pairs as Pair[]));
}

async function pair(actor: Actor, targetWorkspaceId: string, pairs: Pair[]): Promise<void> {
  const ends = await promotionEnds(actor, targetWorkspaceId);
  const [source, target] = await Promise.all([readSide(ends.source), readSide(ends.target)]);
  const [mineById, theirsById] = [byId(source), byId(target)];
  // Each part takes one pair: the same pair named twice counts once.
  const wanted = [...new Map(pairs.map((p) => [`${idKey(p.kind, p.sourceId)} ${p.targetId}`, p])).values()];
  if (new Set(wanted.map((p) => idKey(p.kind, p.sourceId))).size < wanted.length || new Set(wanted.map((p) => idKey(p.kind, p.targetId))).size < wanted.length) throw new Refused("A part can be paired with one other part only.");
  const writes: { kind: PromotionKind; mine: Part; theirs: Part; keep: "mine" | "theirs" }[] = [];
  for (const { kind, sourceId, targetId } of wanted) {
    const mine = visiblePart(mineById, kind, sourceId);
    const theirs = visiblePart(theirsById, kind, targetId);
    if (mine.lineage === theirs.lineage) continue;
    if (source.parts.has(refOf(kind, theirs.lineage)) || target.parts.has(refOf(kind, mine.lineage))) throw new Refused("One of the two is already paired with another part. Undo that pair first.");
    const table = KIND_TABLES[kind];
    // The one identity that other Workspaces of the Organisation also carry is the one that stays.
    const [theirsUsed, mineUsed] = await Promise.all([usedElsewhere(ends, table, theirs.lineage), usedElsewhere(ends, table, mine.lineage)]);
    if (theirsUsed && mineUsed) throw new Refused("Each of the two is already paired with a part in another Workspace. Undo one of those pairs first.");
    writes.push({ kind, mine, theirs, keep: theirsUsed ? "theirs" : "mine" });
  }
  for (const { kind, mine, theirs, keep } of writes) {
    if (keep === "theirs") await setLineage(KIND_TABLES[kind], ends.source.workspaceId, mine.id, theirs.lineage);
    else await setLineage(KIND_TABLES[kind], ends.target.workspaceId, theirs.id, mine.lineage);
    await pairInside(ends, kind, mine.id, theirs.id);
  }
}

/** Undoes a pair: the target's part, and what is inside it, get identities of their own again. */
export async function undoPair(actor: Actor, input: { targetWorkspaceId: string } & PartRef): Promise<void> {
  refuseInDemo(actor);
  checkInput({ kind: input.kind, targetId: input.id }, ["targetId"]);
  await paced(actor, () => unpair(actor, input));
}

async function unpair(actor: Actor, input: { targetWorkspaceId: string } & PartRef): Promise<void> {
  const ends = await promotionEnds(actor, input.targetWorkspaceId);
  const target = await readSide(ends.target);
  const part = visiblePart(byId(target), input.kind, input.id);
  const source = await readSide(ends.source);
  if (!source.parts.get(refOf(input.kind, part.lineage))?.seen) throw new Forbidden();
  if (await usedElsewhere(ends, KIND_TABLES[input.kind], part.lineage)) throw new Refused("A third Workspace of your Organisation has this part too, so this pair cannot be undone.");
  await setLineage(KIND_TABLES[input.kind], ends.target.workspaceId, part.id, crypto.randomUUID());
  for (const { table, parent } of INSIDE[input.kind] ?? []) {
    const rows = await db().from(table).select("id").eq(parent, part.id).eq("workspace_id", ends.target.workspaceId).throwOnError();
    for (const row of rows.data ?? []) await setLineage(table, ends.target.workspaceId, String(row.id), crypto.randomUUID());
  }
  await dropBase(ends.source.workspaceId, ends.target.workspaceId, input.kind, part.lineage);
}
