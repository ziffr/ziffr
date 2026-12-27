// Hierarchies in a Pack (spec 0131, GLOSSARY: Hierarchy, Hierarchy Item, Hierarchy Number, Pack): the shape of a
// Hierarchy a ziffr.pack/7 carries, and what a schema cannot say about it.
// Security: a file holds names and settings only. It has no field for a person, an e-mail address, a value or Item Access:
// whoever sets the Pack up owns every Hierarchy Item and decides who may see it.
import type { Schema } from "./json-check.js";
import { itemKey, plainText } from "./file-text.js";
import type { Pack } from "./pack.js";

/** The limits of the Hierarchies of a Pack. `bytes` bounds them all together, so the stored manifest still holds them. */
export const PACK_HIERARCHY_LIMITS = { hierarchies: 10, items: 1000, numbers: 10, name: 120, unit: 20, bytes: 120_000 } as const;

/** One Hierarchy Number of a Hierarchy in a Pack: its settings, never a value. */
export type PackHierarchyNumber = {
  name: string;
  rule: "added_up" | "own";
  kind: "number" | "rating";
  period: "day" | "week" | "month" | "quarter" | "year";
  aggregation: "sum" | "average" | "last" | "none";
  format?: "number" | "currency" | "percent";
  unit?: string;
  unitPosition?: "before" | "after";
  polarity?: "higher" | "lower" | "target";
  decimals?: number;
  scale?: { label: string; value: number }[];
};

/** A Hierarchy in a Pack: its Items by name, each with the Item above it (`parent`), and its Hierarchy Numbers. */
export type PackHierarchy = { key: string; name: string; items: { name: string; parent?: string }[]; numbers: PackHierarchyNumber[] };

const object = (properties: Record<string, Schema>, required: string[]): Schema => ({ type: "object", properties, required, additionalProperties: false });
const itemName = plainText(PACK_HIERARCHY_LIMITS.name);

/** The top-level field `hierarchies` of ziffr.pack/7, as a schema. */
export const HIERARCHIES_FIELD: Schema = {
  type: "array",
  maxItems: PACK_HIERARCHY_LIMITS.hierarchies,
  description: "Hierarchies to set up: names and settings only, never people, values or access.",
  items: object(
    {
      key: itemKey("the key of the Hierarchy, unique among the Pack's Hierarchies"),
      name: itemName,
      items: { type: "array", minItems: 1, maxItems: PACK_HIERARCHY_LIMITS.items, items: object({ name: itemName, parent: itemName }, ["name"]) },
      numbers: {
        type: "array",
        maxItems: PACK_HIERARCHY_LIMITS.numbers,
        items: object(
          {
            name: itemName,
            rule: { enum: ["added_up", "own"] },
            kind: { enum: ["number", "rating"] },
            period: { enum: ["day", "week", "month", "quarter", "year"] },
            aggregation: { enum: ["sum", "average", "last", "none"] },
            format: { enum: ["number", "currency", "percent"] },
            unit: plainText(PACK_HIERARCHY_LIMITS.unit),
            unitPosition: { enum: ["before", "after"] },
            polarity: { enum: ["higher", "lower", "target"] },
            decimals: { type: "integer", minimum: 0, maximum: 6 },
            scale: { type: "array", minItems: 2, maxItems: 12, items: object({ label: plainText(40), value: { type: "number", minimum: 0, maximum: 1000 } }, ["label", "value"]) },
          },
          ["name", "rule", "kind", "period", "aggregation"],
        ),
      },
    },
    ["key", "name", "items", "numbers"],
  ),
};

/** Names as Ziffr compares them: without case and outer or repeated spaces. */
const same = (s: string) => s.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();

/** What Hierarchies take as the stored manifest writes them. */
export const hierarchyBytes = (list: PackHierarchy[]): number => new TextEncoder().encode(JSON.stringify(list)).length;

/** Said of Hierarchies over `PACK_HIERARCHY_LIMITS.bytes`. */
export const TOO_LARGE = "too large for one Starter Kit.";

/** What the schema cannot say: unique keys and names, parents that exist and do not circle, numbers that can be added up,
 * and a size the stored manifest holds. */
export function checkHierarchies(p: Pack, at: (path: string, message: string) => void): void {
  const list = p.hierarchies ?? [];
  // A file too large is refused at once: nothing more is worked through.
  if (hierarchyBytes(list) > PACK_HIERARCHY_LIMITS.bytes) return at("hierarchies", `are ${TOO_LARGE}`);
  const keys = new Set<string>();
  const names = new Set<string>();
  list.forEach((h, i) => {
    const here = `hierarchies[${i}]`;
    if (keys.has(h.key)) at(`${here}.key`, `“${h.key}” is used twice.`);
    if (names.has(same(h.name))) at(`${here}.name`, `“${h.name}” is used twice.`);
    keys.add(h.key);
    names.add(same(h.name));
    const parents = new Map<string, string | undefined>();
    h.items.forEach((x, j) => {
      if (parents.has(same(x.name))) at(`${here}.items[${j}].name`, `“${x.name}” is used twice.`);
      parents.set(same(x.name), x.parent === undefined ? undefined : same(x.parent));
    });
    // Names whose way up is known to end, so no chain is walked twice.
    const ends = new Set<string>();
    h.items.forEach((x, j) => {
      if (x.parent === undefined) return;
      if (!parents.has(same(x.parent))) return at(`${here}.items[${j}].parent`, `names “${x.parent}”, which is not an item of this Hierarchy.`);
      const seen = new Set([same(x.name)]);
      for (let above: string | undefined = same(x.parent); above !== undefined && !ends.has(above); above = parents.get(above)) {
        if (seen.has(above)) return at(`${here}.items[${j}].parent`, "goes in a circle.");
        seen.add(above);
      }
      for (const name of seen) ends.add(name);
    });
    const numberNames = new Set<string>();
    h.numbers.forEach((n, j) => {
      if (numberNames.has(same(n.name))) at(`${here}.numbers[${j}].name`, `“${n.name}” is used twice.`);
      numberNames.add(same(n.name));
      if (n.rule === "added_up" && (n.kind === "rating" || n.aggregation === "none")) at(`${here}.numbers[${j}].rule`, "cannot add up a Rating or a number that does not combine.");
      if ((n.kind === "rating") !== (n.scale !== undefined)) at(`${here}.numbers[${j}].scale`, "belongs to a Rating, and every Rating has one.");
    });
  });
}
