// GET /api/v1/hierarchies/items/{itemId} (spec 0131; GLOSSARY: Hierarchy Item, Hierarchy Number, Hierarchy cell): one item
// and the items directly below it, one number and period, only what the key's creator sees on the web (Item Access flows
// down; an added-up figure only where every part is visible). Scope metrics:read. A paid feature: the reading is in ee/.
import { readItemWithKey, type TableRow } from "@ziffr/ee-hierarchies";
import { json, keyRoute } from "@/lib/api";
import { hierarchyItemQuery, HierarchyItemView } from "../../../schemas";

const row = (r: TableRow) => ({
  id: r.itemId,
  name: r.name,
  has_below: r.hasBelow,
  added_up: r.sum && { value: r.sum.value, count_in: r.sum.countIn, count_of: r.sum.countOf, updating: r.sum.updating },
  own: r.own,
  metric: r.slug,
  own_counts_above: r.ownRollsUp,
  not_applicable: r.notApplicable,
  target: r.target,
  gap: r.gap,
});

/** Reads one item with the items directly below it. */
export const GET = keyRoute<{ params: Promise<{ itemId: string }> }>("metrics:read", async (actor, req, ctx) => {
  const query = hierarchyItemQuery.parse(Object.fromEntries(new URL(req.url).searchParams));
  const t = await readItemWithKey(actor, { itemId: (await ctx.params).itemId, numberId: query.number, period: query.period });
  return json(HierarchyItemView.parse({
    hierarchy: t.hierarchy,
    path: t.path,
    numbers: t.numbers,
    number: t.number && { id: t.number.id, name: t.number.name, added_up: t.number.addedUp, period: t.number.span, unit: t.number.unit, decimals: t.number.decimals },
    period_start: t.period?.start ?? null,
    previous_period: t.period?.previous ?? null,
    next_period: t.period?.next ?? null,
    item: row(t.item),
    below: t.below.map(row),
  }));
});
