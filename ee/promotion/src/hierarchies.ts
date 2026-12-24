// Promotion (spec 0136, ticket #3659): the rows of the Hierarchies being promoted (GLOSSARY: Hierarchy). An item or a
// number new to the target is made, without an owner for an item; an item in both takes the source's name and places
// where the preview says so; items only in the target stay. The tree's own rules are checked before anything is written.
import { randomUUID } from "node:crypto";
import { Refused } from "@ziffr/core/actor";
import { db } from "@ziffr/core/db";
import { assertFeature } from "@ziffr/core/feature-access";
import { createMissingCells, rewriteCells } from "@ziffr/core/hierarchy-cells";
import { openRows, sealedPatch, sealRow } from "@ziffr/core/sealed-columns";
import type { Period } from "@ziffr/core/types";
import { HIERARCHY_FULL, HIERARCHY_LIMITS, treeProblem } from "@ziffr/ee-hierarchies";
import type { Plan } from "./apply";
import { REF } from "./refs";
import { held, partKey } from "./write";

type Place = { parent: string | null; from: string; last: string | null };
const NUMBER_FIELDS = ["name", "rule", "kind", "scale", "period", "aggregation", "format", "unit", "unit_position", "polarity", "decimals", "tell_leads"] as const;
const itemRef = (lineage: string) => `${REF}item:${lineage}`;

/** Adds the Hierarchies' row operations to the plan; `after` makes their cells once they are written. */
export async function hierarchyOps(plan: Plan): Promise<{ after: () => Promise<void> }> {
  const list = plan.writing.filter((x) => x.shown.kind === "hierarchy");
  const ws = plan.target.workspaceId;
  const later: (() => Promise<void>)[] = [];
  const after = async () => { for (const run of later) await run(); };
  if (!list.length) return { after };
  await assertFeature(plan.target, "hierarchies");
  const made = list.filter((w) => !w.onto).length;
  if (made) {
    const { count } = await db().from("hierarchies").select("id", { count: "exact", head: true }).eq("workspace_id", ws).throwOnError();
    if ((count ?? 0) + made > HIERARCHY_LIMITS.hierarchies) throw new Refused(HIERARCHY_FULL.hierarchies);
  }

  for (const w of list) {
    const part = partKey("hierarchy", w.from.lineage);
    const fields = w.from.fields;
    const [row, items, numbers, places] = await Promise.all([
      db().from("hierarchies").select("version").eq("workspace_id", ws).eq("id", w.id).maybeSingle().throwOnError(),
      db().from("hierarchy_items").select("id, lineage_id, name").eq("workspace_id", ws).eq("hierarchy_id", w.id).limit(HIERARCHY_LIMITS.items).throwOnError(),
      db().from("hierarchy_numbers").select("*").eq("workspace_id", ws).eq("hierarchy_id", w.id).limit(1000).throwOnError(),
      db().from("hierarchy_memberships").select("id, item_id, parent_id, from_month, last_month").eq("workspace_id", ws).eq("hierarchy_id", w.id).limit(HIERARCHY_LIMITS.places).throwOnError(),
    ]);
    if (!w.onto) {
      const sealed = await sealRow("hierarchies", ws, { id: w.id, name: String(fields.name) });
      plan.ops.push({ part, table: "hierarchies", op: "insert", values: { ...sealed, version: 1, lineage_id: w.from.lineage, created_by: plan.actor.personId } });
    } else {
      // The version moves with every change, so someone editing the tree meanwhile is told to look again.
      const name = w.take.has("name") ? await sealedPatch("hierarchies", ws, w.id as unknown as number, { name: fields.name }) : {};
      plan.ops.push({ part, table: "hierarchies", op: "update", key: { id: w.id }, values: { ...name, version: Number(row.data!.version) + 1 }, expect: held(row.data!, ["version"]) });
    }

    // Items first, so that a place may sit under an item made here.
    const itemIds = new Map((items.data ?? []).map((i) => [itemRef(i.lineage_id), String(i.id)]));
    const lineages = [...w.from.items.keys()].filter((l) => `${l}/places` in fields);
    const names = new Map(((await openRows("hierarchy_items", ws, items.data ?? [])) as { id: string; name: string }[]).map((i) => [i.id, i.name]));
    for (const lineage of lineages) {
      const name = String(fields[`${lineage}/name`]);
      const old = itemIds.get(itemRef(lineage));
      if (!old) {
        const id = randomUUID();
        itemIds.set(itemRef(lineage), id);
        const sealed = await sealRow("hierarchy_items", ws, { id, name });
        plan.ops.push({ part, table: "hierarchy_items", op: "insert", values: { ...sealed, hierarchy_id: w.id, lineage_id: lineage, owner_id: null } });
        plan.todo.push(`Name who owns ${name} in the Hierarchy ${w.shown.name}.`);
      } else if (w.take.has(`${lineage}/name`)) {
        plan.ops.push({ part, table: "hierarchy_items", op: "update", key: { id: old }, values: await sealedPatch("hierarchy_items", ws, old as unknown as number, { name }), expect: held(items.data!.find((i) => String(i.id) === old)!, ["name"]) });
      }
      names.set(itemIds.get(itemRef(lineage))!, name);
    }

    // Places: those of an item that takes the source's are replaced as a whole.
    let tree = (places.data ?? []).map((p) => ({ itemId: String(p.item_id), parentId: p.parent_id === null ? null : String(p.parent_id), from: String(p.from_month), last: p.last_month as string | null }));
    for (const lineage of lineages) {
      const id = itemIds.get(itemRef(lineage))!;
      const isNew = !(items.data ?? []).some((i) => i.lineage_id === lineage);
      if (!isNew && !w.take.has(`${lineage}/places`)) continue;
      for (const p of (places.data ?? []).filter((x) => String(x.item_id) === id)) plan.ops.push({ part, table: "hierarchy_memberships", op: "delete", key: { id: p.id }, expect: held(p, ["item_id", "parent_id", "from_month", "last_month"]) });
      tree = tree.filter((p) => p.itemId !== id);
      for (const p of fields[`${lineage}/places`] as Place[]) {
        const parent = p.parent === null ? null : itemIds.get(p.parent);
        if (parent === undefined) throw new Refused(`${w.shown.name}: ${names.get(id)} sits under an item that is not taken along. Take the source's definition of it too.`);
        tree.push({ itemId: id, parentId: parent, from: p.from, last: p.last });
        plan.ops.push({ part, table: "hierarchy_memberships", op: "insert", values: { hierarchy_id: w.id, item_id: id, parent_id: parent, from_month: p.from, last_month: p.last } });
      }
    }
    const problem = treeProblem(tree, (id) => names.get(id) ?? "An item");
    if (problem) throw new Refused(`${w.shown.name}: ${problem}`);
    if (tree.length > HIERARCHY_LIMITS.places) throw new Refused(HIERARCHY_FULL.places);

    let live = (numbers.data ?? []).filter((n) => !n.removed_at).length;
    for (const lineage of [...w.from.items.keys()].filter((l) => `${l}/rule` in fields)) {
      const old = (numbers.data ?? []).find((n) => n.lineage_id === lineage);
      if (old?.removed_at) throw new Refused(`${w.shown.name}: the number ${w.from.items.get(lineage)} was removed here. Bring it back first.`);
      const wanted = NUMBER_FIELDS.filter((f) => !old || w.take.has(`${lineage}/${f}`));
      const values: Record<string, unknown> = Object.fromEntries(wanted.map((f) => [f, fields[`${lineage}/${f}`] ?? null]));
      if (!old) {
        live++;
        const id = randomUUID();
        const sealed = await sealRow("hierarchy_numbers", ws, { id, name: values.name });
        plan.ops.push({ part, table: "hierarchy_numbers", op: "insert", values: { ...values, ...sealed, hierarchy_id: w.id, lineage_id: lineage } });
      } else if (wanted.length) {
        if ("period" in values || "kind" in values || "rule" in values) throw new Refused(`${w.shown.name}: a number's period, kind and how it is worked out are changed on the Hierarchy itself, not by a Promotion.`);
        const patch = await sealedPatch("hierarchy_numbers", ws, old.id as unknown as number, values);
        plan.ops.push({ part, table: "hierarchy_numbers", op: "update", key: { id: old.id }, values: patch, expect: held(old, Object.keys(patch)) });
      }
    }
    if (live > HIERARCHY_LIMITS.numbers) throw new Refused(`${w.shown.name}: a Hierarchy holds at most ${HIERARCHY_LIMITS.numbers} numbers.`);

    // Cells are made from the written tree, and take the numbers' names, units and periods.
    later.push(async () => {
      await createMissingCells(plan.target, w.id);
      const open = (await openRows("hierarchy_numbers", ws, (await db().from("hierarchy_numbers").select("id, name, unit, period").eq("workspace_id", ws).eq("hierarchy_id", w.id).is("removed_at", null).throwOnError()).data ?? [])) as { id: string; name: string; unit: string; period: Period }[];
      for (const n of open) await rewriteCells(plan.target, n.id, { name: n.name, unit: n.unit, period: n.period });
    });
  }
  return { after };
}
