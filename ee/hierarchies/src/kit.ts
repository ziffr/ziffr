// Hierarchies in a Starter Kit (spec 0131, GLOSSARY: Hierarchy, Pack): reads Hierarchies as names and settings for a kit,
// and makes the Hierarchies a kit brings, through the same functions the screens use.
// Security: every function checks the acting person (Owner or Admin as a person, and the feature). Nothing read holds a
// person, an e-mail address, a value or Item Access; what is made is owned by the acting person alone.
// Ziffr Business License, see ../../LICENSE.
import type { Actor } from "@ziffr/core/actor";
import { db } from "@ziffr/core/db";
import { assertFeature, FeatureUnavailable } from "@ziffr/core/feature-access";
import { NO_HIERARCHIES, registerHierarchyKit, type HierarchyKit, type PackHierarchy, type PackHierarchyNumber } from "@ziffr/core/hierarchy-kit-hook";
import { otherNameKey } from "@ziffr/core/other-names";
import { openRows } from "@ziffr/core/sealed-columns";
import { DEMO_WORKSPACE_ID } from "@ziffr/core/team";
import { workspaceToday } from "@ziffr/core/workspace-clock";
import { createHierarchy, getHierarchy, listHierarchies, mayUseHierarchies, previewHierarchy } from "./hierarchies";
import { attachNumber } from "./numbers";
import { placesIn } from "./tree";

/** Whether the Workspace has a feature. */
async function has(actor: Actor, feature: "hierarchies" | "goals_ratings"): Promise<boolean> {
  try {
    await assertFeature(actor, feature);
    return true;
  } catch (e) {
    if (e instanceof FeatureUnavailable) return false;
    throw e;
  }
}

/** The structure a Hierarchy has this month, as names with the name above each. Planned changes of later months stay
 * out: a kit must not tell of a reorganisation nobody has announced. */
async function treeOf(actor: Actor, id: string): Promise<{ name: string; items: PackHierarchy["items"] }> {
  const h = await getHierarchy(actor, id);
  const month = `${(await workspaceToday(actor.workspaceId)).slice(0, 7)}-01`;
  const names = new Map(h.items.map((i) => [i.id, i.name]));
  const items = placesIn(h.places, month).map((p) => ({ name: names.get(p.itemId)!, ...(p.parentId ? { parent: names.get(p.parentId)! } : {}) }));
  return { name: h.name, items };
}

async function numbersOf(actor: Actor, id: string): Promise<PackHierarchyNumber[]> {
  const { data } = await db().from("hierarchy_numbers").select("id, name, rule, kind, period, aggregation, format, unit, unit_position, polarity, decimals, scale").eq("workspace_id", actor.workspaceId).eq("hierarchy_id", id).is("removed_at", null).order("created_at").throwOnError();
  const rows = (await openRows("hierarchy_numbers", actor.workspaceId, data)) as (Omit<PackHierarchyNumber, "unitPosition" | "scale"> & { unit_position: PackHierarchyNumber["unitPosition"]; scale: PackHierarchyNumber["scale"] | null })[];
  return rows.map((n) => ({
    name: n.name, rule: n.rule, kind: n.kind, period: n.period, aggregation: n.aggregation,
    ...(n.kind === "rating"
      ? { scale: (n.scale ?? []).map((s) => ({ label: s.label, value: s.value })) }
      : { format: n.format, unit: n.unit, unitPosition: n.unit_position, polarity: n.polarity, decimals: n.decimals }),
  }));
}

const csvCell = (s: string) => `"${s.replaceAll('"', '""')}"`;

/** The hook's functions. */
export const hierarchyKitFunctions: HierarchyKit = {
  async list(actor) {
    // The demo has no Hierarchies to take: listHierarchies refuses there, and the export dialog must still open.
    if (actor.workspaceId === DEMO_WORKSPACE_ID) return [];
    return mayUseHierarchies(actor) && (await has(actor, "hierarchies")) ? listHierarchies(actor) : [];
  },
  async read(actor, ids) {
    const leftOut: { name: string; why: string }[] = [];
    const hierarchies: PackHierarchy[] = [];
    const listed = await hierarchyKitFunctions.list(actor);
    for (const [n, id] of ids.entries()) {
      const found = listed.find((h) => h.id === id);
      if (!found) {
        leftOut.push({ name: "A Hierarchy", why: (await has(actor, "hierarchies")) ? "It was not found, or only an Owner or Admin may add it." : NO_HIERARCHIES });
        continue;
      }
      const tree = await treeOf(actor, id);
      if (!tree.items.length) {
        leftOut.push({ name: tree.name, why: "Its structure starts in a later month." });
        continue;
      }
      hierarchies.push({ key: `hierarchy-${n + 1}`, name: tree.name, items: tree.items, numbers: await numbersOf(actor, id) });
    }
    return { hierarchies, leftOut };
  },
  async refusal(actor) {
    if (!mayUseHierarchies(actor)) return "Only an Owner or an Admin can set up Hierarchies.";
    return (await has(actor, "hierarchies")) ? null : NO_HIERARCHIES;
  },
  async create(actor, hierarchy, from) {
    // A Hierarchy of the same name stays as it is: a kit never changes or duplicates what a Workspace keeps.
    if ((await listHierarchies(actor)).some((h) => otherNameKey(h.name) === otherNameKey(hierarchy.name))) return { made: false, leftOut: [] };
    const file = ["Item,Parent,Owner email", ...hierarchy.items.map((i) => `${csvCell(i.name)},${csvCell(i.parent ?? "")},`)].join("\n");
    const input = { name: hierarchy.name, from, file };
    const { previewKey } = await previewHierarchy(actor, input);
    const { id } = await createHierarchy(actor, { ...input, previewKey });
    const leftOut: string[] = [];
    const ratings = await has(actor, "goals_ratings");
    for (const n of hierarchy.numbers) {
      if (n.kind === "rating" && !ratings) { leftOut.push(n.name); continue; }
      await attachNumber(actor, { ...n, hierarchyId: id, scalePreset: n.scale ? "custom" : undefined });
    }
    return { made: true, leftOut };
  },
};

/** Registers Hierarchies for Starter Kits, at server start. */
export function registerStarterKitHierarchies(): void {
  registerHierarchyKit(hierarchyKitFunctions);
}
